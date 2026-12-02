import React, { useEffect, useMemo, useState } from "react";
import { api } from "../../hooks/useApi";
import { hojeBrasiliaISO, dataCivilPeriodo } from "../../utils/horario-brasilia";
import { CampoAdiantamento13 } from "./CampoAdiantamento13";
import { motivoSemAdiantamento13, periodoPodeAdiantar13 } from "../../utils/feriasAdiantamento13";
import {
  diasCorridos,
  motivoVedacaoInicio,
  somarDiasIso,
  validarPeriodosEstagiario,
  validarPeriodosFerias,
  type CalendarioFerias
} from "../../utils/feriasRegras";

/** Ciclo de férias como vem de /auditoria/rh/funcionarios/:id/ferias/saldo. */
export interface CicloFeriasRh {
  numero: number;
  inicio: string;
  fim: string;
  diasPorCiclo?: number;
  /** Ciclo em formação: gozo só a partir desta data (YYYY-MM-DD). */
  liberaEm?: string | null;
  emFormacao?: boolean;
  diasDisponiveis?: number;
  status?: "DISPONIVEL" | "EM_ANALISE" | "CONFIGURADO";
}

/** Solicitação de férias a alterar (metadados.periodos no formato da solicitação). */
export interface FeriasParaAlterar {
  id: string;
  metadados: Record<string, unknown> | null;
}

interface ConfigFerias {
  feriasAntecedenciaMinDias: number;
  feriasMinimoGrandePeriodo: number;
  feriasMinimoOutrosPeriodos: number;
  feriasMaxPeriodos: number;
  feriasMaxDiasVenda: number;
  feriasVedacaoPreFeriadoDias: number;
}

const CFG_PADRAO: ConfigFerias = {
  feriasAntecedenciaMinDias: 30,
  feriasMinimoGrandePeriodo: 14,
  feriasMinimoOutrosPeriodos: 5,
  feriasMaxPeriodos: 3,
  feriasMaxDiasVenda: 10,
  feriasVedacaoPreFeriadoDias: 1
};

interface LinhaPeriodo {
  inicio: string;
  fim: string;
  /** Adiantamento da 1ª parcela do 13º neste período. */
  adiantamento13?: boolean;
}

const fmtBr = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");

/** Mensagem de sucesso conforme a etapa em que a solicitação entrou. */
function mensagemConcluido(o_que: string, status?: string) {
  return status === "PENDENTE"
    ? `${o_que} e enviada à aprovação do chefe imediato. Depois dela, em Aprovações (etapa RH), anexe o Aviso e o Recibo de Férias. O funcionário e o chefe foram avisados.`
    : `${o_que} e enviada à etapa do RH (não há chefe para aprovar). Próximo passo: em Aprovações, anexar o Aviso e o Recibo de Férias. O funcionário foi avisado.`;
}

/**
 * Formulário do RH para agendar ou alterar férias de um funcionário
 * (Auditoria → Funcionário → Férias). Mesmas regras do funcionário, sem antecedência;
 * a vedação pode ser ignorada; justificativa obrigatória; confirmação antes de gravar.
 */
export function FormFeriasRh({
  funcionarioId,
  token,
  ciclos,
  isEstagiario = false,
  alterar,
  consolidar = false,
  onConcluido,
  onCancelar
}: {
  funcionarioId: string;
  token: string;
  ciclos: CicloFeriasRh[];
  isEstagiario?: boolean;
  /** Presente = alterar estas férias; ausente = agendar novo ciclo. */
  alterar?: FeriasParaAlterar | null;
  /** Registra férias já formalizadas e aprovadas por outros meios: nasce aprovada, sem fluxo. */
  consolidar?: boolean;
  onConcluido: (mensagem: string) => void;
  onCancelar: () => void;
}) {
  const metaOrig = alterar?.metadados ?? null;
  const periodosOrig = useMemo<LinhaPeriodo[]>(
    () =>
      Array.isArray(metaOrig?.periodos)
        ? (metaOrig!.periodos as Array<{ dataInicio: string; dataFim: string }>).map((p) => ({
            inicio: dataCivilPeriodo(p.dataInicio),
            fim: dataCivilPeriodo(p.dataFim)
          }))
        : [],
    [metaOrig]
  );
  const totalOriginal =
    Number(metaOrig?.totalDiasGozo ?? 0) + Number(metaOrig?.diasVendidos ?? 0) ||
    Number(metaOrig?.totalDias ?? 0);

  const ciclosAgendaveis = ciclos.filter((c) => c.status !== "CONFIGURADO");
  const [cicloNumero, setCicloNumero] = useState<number | null>(
    alterar ? null : (ciclosAgendaveis[0]?.numero ?? null)
  );
  /* Registro antigo ("Sim" geral): já vem marcado o único período que cabe na janela. */
  const elegiveisOrig = periodosOrig.filter((p) => periodoPodeAdiantar13(p.inicio, p.fim));
  const marcadoOrig =
    (metaOrig?.adiantamento13Periodo as { inicio?: string; fim?: string } | undefined) ??
    (metaOrig?.adiantamento13 === true && elegiveisOrig.length === 1
      ? elegiveisOrig[0]
      : undefined);
  const [linhas, setLinhas] = useState<LinhaPeriodo[]>(
    periodosOrig.length
      ? periodosOrig.map((p) => ({
          ...p,
          adiantamento13:
            !!marcadoOrig && p.inicio === marcadoOrig.inicio && p.fim === marcadoOrig.fim
        }))
      : [{ inicio: "", fim: "" }]
  );
  const [diasVendidos, setDiasVendidos] = useState<number>(Number(metaOrig?.diasVendidos ?? 0));
  /* Período do adiantamento do 13º: o marcado (e ainda válido) entre as linhas. */
  const periodoAd13 = linhas.find(
    (l) => l.adiantamento13 && l.inicio && l.fim && periodoPodeAdiantar13(l.inicio, l.fim)
  );
  const [justificativa, setJustificativa] = useState("");
  const [ignorarVedacao, setIgnorarVedacao] = useState(false);
  const [obsDocumentos, setObsDocumentos] = useState("");
  const [cfg, setCfg] = useState<ConfigFerias>(CFG_PADRAO);
  const [calendario, setCalendario] = useState<CalendarioFerias | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");

  useEffect(() => {
    api
      .get<ConfigFerias>("/ponto/config/solicitacoes", token)
      .then((c) => c && setCfg({ ...CFG_PADRAO, ...c }))
      .catch(() => {});
  }, [token]);

  /* Calendário de vedação cobrindo os inícios informados. */
  const chaveInicios = [...new Set(linhas.map((l) => l.inicio).filter(Boolean))].sort().join(",");
  useEffect(() => {
    if (!chaveInicios) return;
    const datas = chaveInicios.split(",");
    let ativo = true;
    api
      .get<CalendarioFerias>(
        `/auditoria/rh/funcionarios/${funcionarioId}/ferias/calendario?de=${datas[0]}&ate=${somarDiasIso(datas[datas.length - 1], 10)}`,
        token
      )
      .then((r) => ativo && setCalendario(r ?? null))
      .catch(() => ativo && setCalendario(null));
    return () => {
      ativo = false;
    };
  }, [chaveInicios, funcionarioId, token]);

  const ciclo = ciclos.find((c) => c.numero === cicloNumero) ?? null;
  /* Agendar: o ciclo inteiro (pedido em análise é substituído). Alterar: o total original. */
  const totalAlvo = alterar ? totalOriginal : (ciclo?.diasPorCiclo ?? 30);
  const preenchidas = linhas.filter((l) => l.inicio && l.fim);
  const totalGozo = preenchidas.reduce((s, l) => s + Math.max(0, diasCorridos(l.inicio, l.fim)), 0);
  const venda = isEstagiario ? 0 : Math.max(0, Math.floor(diasVendidos || 0));
  const total = totalGozo + venda;

  const periodos = linhas.map((l) => ({ inicio: l.inicio, fim: l.fim }));
  const erros: string[] = [];
  if (!alterar && !ciclo) erros.push("Escolha o ciclo de férias.");
  if (linhas.some((l) => !l.inicio || !l.fim)) erros.push("Informe início e fim de cada período.");
  else if (isEstagiario) {
    if (total > totalAlvo) erros.push(`Total (${total}) excede os ${totalAlvo} dias.`);
    erros.push(
      ...validarPeriodosEstagiario({
        periodos,
        maxPeriodoDias: (ciclo?.diasPorCiclo ?? 30) <= 15 ? 10 : 30,
        regras: {
          antecedenciaMinDias: cfg.feriasAntecedenciaMinDias,
          vedacaoPreFeriadoDias: cfg.feriasVedacaoPreFeriadoDias
        },
        hoje: hojeBrasiliaISO(),
        calendario: calendario ?? { diasUteis: [], feriados: [] },
        liberaEm: ciclo?.liberaEm ?? null,
        ignorarAntecedencia: true,
        ignorarVedacao: ignorarVedacao || !calendario
      })
    );
  } else {
    erros.push(
      ...validarPeriodosFerias({
        periodos,
        diasVenda: venda,
        regras: {
          antecedenciaMinDias: cfg.feriasAntecedenciaMinDias,
          minimoGrandePeriodo: cfg.feriasMinimoGrandePeriodo,
          minimoOutrosPeriodos: cfg.feriasMinimoOutrosPeriodos,
          maxPeriodos: cfg.feriasMaxPeriodos,
          maxDiasVenda: cfg.feriasMaxDiasVenda,
          vedacaoPreFeriadoDias: cfg.feriasVedacaoPreFeriadoDias
        },
        hoje: hojeBrasiliaISO(),
        calendario: calendario ?? { diasUteis: [], feriados: [] },
        liberaEm: ciclo?.liberaEm ?? null,
        ignorarAntecedencia: true,
        ignorarVedacao: ignorarVedacao || !calendario
      })
    );
    if (total !== totalAlvo) {
      erros.push(`Gozo + venda deve somar ${totalAlvo} dias (agora: ${total}).`);
    }
  }
  const temVedacao =
    !!calendario &&
    linhas.some(
      (l) => l.inicio && motivoVedacaoInicio(l.inicio, cfg.feriasVedacaoPreFeriadoDias, calendario)
    );
  const justificativaOk = justificativa.trim().length >= 10;
  /* Períodos já iniciados/passados: sem Aviso/Recibo; a observação é obrigatória (o backend confere). */
  const hojeForm = hojeBrasiliaISO();
  const periodosPassados = [...linhas]
    .filter((l) => l.inicio && l.fim)
    .sort((a, b) => (a.inicio < b.inicio ? -1 : 1))
    .map((l, i) => ({ ...l, ordem: i + 1 }))
    .filter((l) => l.inicio <= hojeForm);
  const obsDocumentosOk =
    !!alterar || periodosPassados.length === 0 || obsDocumentos.trim().length >= 10;
  const podeRevisar = erros.length === 0 && justificativaOk && obsDocumentosOk;

  async function gravar() {
    setEnviando(true);
    setErroEnvio("");
    const body = {
      cicloNumero: cicloNumero ?? undefined,
      periodos,
      diasVendidos: venda,
      ...(periodoAd13 && !isEstagiario
        ? { adiantamento13Periodo: { inicio: periodoAd13.inicio, fim: periodoAd13.fim } }
        : isEstagiario
          ? {}
          : { adiantamento13: false }),
      justificativa: justificativa.trim(),
      ignorarVedacao: ignorarVedacao && temVedacao,
      ...(periodosPassados.length ? { observacaoDocumentos: obsDocumentos.trim() } : {})
    };
    try {
      if (alterar) {
        const r = await api.put<{ status?: string }>(
          `/auditoria/rh/funcionarios/${funcionarioId}/ferias/${alterar.id}`,
          body,
          token
        );
        onConcluido(mensagemConcluido("Reprogramação registrada", r?.status));
      } else if (consolidar) {
        await api.post(
          `/auditoria/rh/funcionarios/${funcionarioId}/ferias/consolidar`,
          body,
          token
        );
        onConcluido(
          "Férias consolidadas: já constam como aprovadas e os afastamentos foram criados. O funcionário foi avisado."
        );
      } else {
        const r = await api.post<{ status?: string }>(
          `/auditoria/rh/funcionarios/${funcionarioId}/ferias`,
          body,
          token
        );
        onConcluido(mensagemConcluido("Férias programadas", r?.status));
      }
    } catch (e) {
      setErroEnvio((e as Error).message || "Não foi possível gravar.");
      setConfirmando(false);
    } finally {
      setEnviando(false);
    }
  }

  const label: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    color: "var(--ink-700)",
    display: "block",
    marginBottom: 4
  };
  const input: React.CSSProperties = {
    width: "100%",
    padding: "8px 8px",
    border: "1px solid rgba(122,30,38,0.14)",
    borderRadius: "var(--radius-md)",
    fontSize: 12.5,
    boxSizing: "border-box",
    background: "#fff"
  };
  const btnMini: React.CSSProperties = {
    padding: "3px 10px",
    borderRadius: 999,
    border: "1px solid rgba(122,30,38,0.18)",
    background: "#fff",
    color: "var(--ink-600)",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer"
  };

  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid rgba(122,30,38,0.14)",
        borderRadius: "var(--radius-lg)",
        padding: 16,
        display: "flex",
        flexDirection: "column",
        gap: 12
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <strong style={{ fontSize: 14, color: "var(--burgundy-600)" }}>
          🏢{" "}
          {alterar
            ? "Alterar férias pelo RH"
            : consolidar
              ? "Consolidar férias já aprovadas"
              : "Agendar férias pelo RH"}
        </strong>
        <button type="button" style={btnMini} onClick={onCancelar} disabled={enviando}>
          Fechar
        </button>
      </div>

      <div
        style={{
          padding: "10px 12px",
          background: "rgba(37,99,235,0.05)",
          border: "1px solid rgba(37,99,235,0.15)",
          borderRadius: "var(--radius-md)",
          fontSize: 12,
          color: "var(--ink-700)",
          lineHeight: 1.55
        }}
      >
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {consolidar ? (
            <li>
              Para férias <strong>já formalizadas e aprovadas por outros meios</strong> (sistema
              legado, papel etc.): ficam <strong>aprovadas na hora</strong>, sem aprovação do chefe.
              Períodos já iniciados ou passados não exigem documentos (informe nas observações);
              <strong> períodos futuros exigem Aviso e Recibo</strong> no sistema.
            </li>
          ) : (
            <li>
              Segue o <strong>mesmo fluxo do pedido do funcionário</strong>: primeiro o{" "}
              <strong>chefe imediato aprova</strong>; depois, em{" "}
              <strong>Aprovações (etapa RH)</strong>, o RH anexa o Aviso e o Recibo de Férias; o
              funcionário assina pelo sistema e então o RH aprova.
            </li>
          )}
          <li>
            Valem as regras do ACT (fracionamento, venda e saldo do ciclo),{" "}
            <strong>sem antecedência</strong>: pode ser qualquer data, inclusive passada.
          </li>
          <li>
            {alterar
              ? "Férias já aprovadas continuam valendo até a nova programação ser aprovada; aí são canceladas e os afastamentos trocados."
              : "Se houver pedido do funcionário em análise neste ciclo, ele será substituído."}
          </li>
          <li>
            {consolidar ? (
              <>
                A <strong>justificativa é obrigatória</strong> (informe a origem da aprovação) e
                fica no histórico; o <strong>funcionário e o chefe</strong> são avisados.
              </>
            ) : (
              <>
                A <strong>justificativa é obrigatória</strong> e o{" "}
                <strong>funcionário e o chefe</strong> são avisados na hora (o chefe recebe o pedido
                de aprovação).
              </>
            )}
          </li>
        </ul>
      </div>

      {!alterar && (
        <div>
          <label style={label}>Ciclo *</label>
          {ciclosAgendaveis.length === 0 ? (
            <p style={{ fontSize: 12.5, color: "var(--ink-500)", margin: 0 }}>
              Todos os ciclos já têm férias aprovadas. Use “Alterar” no histórico abaixo.
            </p>
          ) : (
            <select
              style={{ ...input, maxWidth: 420 }}
              value={cicloNumero ?? ""}
              onChange={(e) => setCicloNumero(Number(e.target.value))}
            >
              {ciclosAgendaveis.map((c) => (
                <option key={c.numero} value={c.numero}>
                  Ciclo {c.numero} — {fmtBr(c.inicio.slice(0, 10))} a {fmtBr(c.fim.slice(0, 10))}
                  {c.status === "EM_ANALISE" ? " (pedido em análise será substituído)" : ""}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {linhas.map((l, i) => {
          const dias = l.inicio && l.fim ? diasCorridos(l.inicio, l.fim) : 0;
          /* Ninguém altera período já iniciado ou usufruído da programação original. */
          const travado =
            !!alterar &&
            periodosOrig.some(
              (o) => o.inicio === l.inicio && o.fim === l.fim && o.inicio <= hojeBrasiliaISO()
            );
          return (
            <div
              key={i}
              style={{
                display: "grid",
                gridTemplateColumns: isEstagiario
                  ? "auto minmax(0,1fr) minmax(0,1fr) auto auto"
                  : "auto minmax(0,1fr) minmax(0,1fr) auto auto auto",
                gap: 8,
                alignItems: "end"
              }}
            >
              <span
                style={{ fontSize: 12, fontWeight: 700, color: "var(--ink-600)", paddingBottom: 9 }}
              >
                {i + 1}º
              </span>
              <div>
                <label style={label}>Início</label>
                <input
                  type="date"
                  style={travado ? { ...input, background: "var(--cream-100)" } : input}
                  value={l.inicio}
                  disabled={travado}
                  title={
                    travado ? "Período já iniciado ou usufruído: não pode ser alterado" : undefined
                  }
                  onChange={(e) =>
                    setLinhas((prev) =>
                      prev.map((x, k) => (k === i ? { ...x, inicio: e.target.value } : x))
                    )
                  }
                />
              </div>
              <div>
                <label style={label}>Fim</label>
                <input
                  type="date"
                  style={travado ? { ...input, background: "var(--cream-100)" } : input}
                  value={l.fim}
                  disabled={travado}
                  min={l.inicio || undefined}
                  onChange={(e) =>
                    setLinhas((prev) =>
                      prev.map((x, k) => (k === i ? { ...x, fim: e.target.value } : x))
                    )
                  }
                />
              </div>
              {!isEstagiario && (
                <CampoAdiantamento13
                  marcado={!!l.adiantamento13}
                  motivo={
                    travado
                      ? "Período já iniciado ou usufruído: não pode ser alterado"
                      : motivoSemAdiantamento13(
                          l.inicio,
                          l.fim,
                          linhas.some(
                            (q, k) =>
                              k !== i && q.adiantamento13 && periodoPodeAdiantar13(q.inicio, q.fim)
                          )
                        )
                  }
                  onChange={(v) =>
                    setLinhas((prev) =>
                      prev.map((x, k) => ({ ...x, adiantamento13: k === i ? v : false }))
                    )
                  }
                  estiloRotulo={label}
                  estiloCampo={input}
                />
              )}
              <span
                style={{ fontSize: 12, color: "var(--ink-500)", paddingBottom: 9, minWidth: 48 }}
              >
                {dias > 0 ? `${dias} dias` : ""}
                {travado ? " · usufruído" : ""}
              </span>
              <button
                type="button"
                title="Remover período"
                style={{ ...btnMini, color: "var(--red)", marginBottom: 4 }}
                disabled={linhas.length === 1 || travado}
                onClick={() => setLinhas((prev) => prev.filter((_, k) => k !== i))}
              >
                −
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ alignSelf: "flex-start" }}
          onClick={() => setLinhas((prev) => [...prev, { inicio: "", fim: "" }])}
        >
          + Adicionar período
        </button>
      </div>

      <div style={{ display: "flex", gap: 16, alignItems: "end", flexWrap: "wrap" }}>
        {!isEstagiario && (
          <div>
            <label style={label}>Dias vendidos (abono pecuniário)</label>
            <select
              style={{ ...input, width: 170 }}
              value={diasVendidos}
              onChange={(e) => setDiasVendidos(Number(e.target.value))}
            >
              <option value={0}>Não vender (0 dia)</option>
              <option value={cfg.feriasMaxDiasVenda}>Vender {cfg.feriasMaxDiasVenda} dias</option>
              {diasVendidos !== 0 && diasVendidos !== cfg.feriasMaxDiasVenda && (
                <option value={diasVendidos}>{diasVendidos} dias (valor já registrado)</option>
              )}
            </select>
          </div>
        )}
        <p
          style={{
            margin: 0,
            fontSize: 12.5,
            color: total === totalAlvo ? "#2f7d4f" : "var(--ink-600)"
          }}
        >
          Total: <strong>{total}</strong> de {totalAlvo} dias ({totalGozo} gozo
          {venda ? ` + ${venda} venda` : ""})
        </p>
      </div>

      {(temVedacao || ignorarVedacao) && (
        <label
          style={{ display: "flex", gap: 8, fontSize: 12.5, color: "#8a6a00", cursor: "pointer" }}
        >
          <input
            type="checkbox"
            style={{ marginTop: 2 }}
            checked={ignorarVedacao}
            onChange={(e) => setIgnorarVedacao(e.target.checked)}
          />
          <span>
            <strong>Permitir começar perto de feriado ou fim de semana</strong>
            <br />
            <span style={{ color: "var(--ink-600)", fontSize: 12 }}>
              Pela regra do ACT, as férias não podem começar nos dias que antecedem feriado ou
              repouso semanal (fim de semana), nem em dia sem expediente. Marque só para liberar
              essa data em caráter excepcional e explique o motivo na justificativa.
            </span>
          </span>
        </label>
      )}

      {periodosPassados.length > 0 && (
        <div>
          <label style={label}>
            Observações — documentos formalizados por outros meios {alterar ? "" : "*"}{" "}
            <span style={{ fontWeight: 400 }}>(mín. 10 caracteres)</span>
          </label>
          <p style={{ margin: "0 0 4px", fontSize: 11.5, color: "var(--ink-500)" }}>
            {periodosPassados.map((p) => `${p.ordem}º período`).join(", ")} já iniciado(s) ou
            passado(s): sem Aviso e Recibo no sistema. Os períodos futuros exigem os dois
            documentos.
            {alterar ? " Períodos já resolvidos na programação anterior são mantidos." : ""}
          </p>
          <textarea
            rows={2}
            value={obsDocumentos}
            onChange={(e) => setObsDocumentos(e.target.value)}
            placeholder="Ex.: Aviso e Recibo assinados em papel, arquivados na pasta funcional…"
            style={{ ...input, fontFamily: "inherit", resize: "vertical" }}
          />
        </div>
      )}

      <div>
        <label style={label}>
          Justificativa do RH * <span style={{ fontWeight: 400 }}>(mín. 10 caracteres)</span>
        </label>
        <textarea
          rows={2}
          style={{ ...input, resize: "vertical" }}
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
          placeholder="Ex.: Programação definida com a gerência; regularização de férias usufruídas…"
        />
      </div>

      {erros.length > 0 && linhas.some((l) => l.inicio) && (
        <div
          style={{
            fontSize: 12,
            color: "var(--red)",
            display: "flex",
            flexDirection: "column",
            gap: 2
          }}
        >
          {erros.map((e) => (
            <span key={e}>⚠ {e}</span>
          ))}
        </div>
      )}
      {erroEnvio && <p style={{ fontSize: 12.5, color: "var(--red)", margin: 0 }}>{erroEnvio}</p>}

      {!confirmando ? (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ alignSelf: "flex-start" }}
          disabled={!podeRevisar}
          onClick={() => setConfirmando(true)}
        >
          Revisar e confirmar
        </button>
      ) : (
        <div
          style={{
            padding: "10px 12px",
            border: "1px solid rgba(47,125,79,0.25)",
            background: "rgba(47,125,79,0.05)",
            borderRadius: "var(--radius-md)",
            fontSize: 12.5,
            display: "flex",
            flexDirection: "column",
            gap: 6
          }}
        >
          <strong>
            Confirme{" "}
            {alterar
              ? "a alteração"
              : consolidar
                ? "a consolidação (aprovada na hora)"
                : "o agendamento"}
            :
          </strong>
          {[...linhas]
            .sort((a, b) => (a.inicio < b.inicio ? -1 : 1))
            .map((l, i) => (
              <span key={i}>
                {i + 1}º período: {fmtBr(l.inicio)} a {fmtBr(l.fim)} (
                {diasCorridos(l.inicio, l.fim)} dias)
              </span>
            ))}
          {venda > 0 && <span>+ {venda} dias vendidos</span>}
          <span>
            Justificativa: <em>{justificativa.trim()}</em>
          </span>
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={enviando}
              onClick={() => void gravar()}
            >
              {enviando ? "Gravando…" : "Confirmar"}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={enviando}
              onClick={() => setConfirmando(false)}
            >
              Voltar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
