import React, { useEffect, useState } from "react";
import { api } from "../../hooks/useApi";
import { hojeBrasiliaISO } from "../../utils/horario-brasilia";
import { diasCorridos } from "../../utils/feriasRegras";
import { CampoAdiantamento13 } from "./CampoAdiantamento13";
import { periodosDeFerias } from "../../utils/feriasDocumentos";
import { motivoSemAdiantamento13, periodoPodeAdiantar13 } from "../../utils/feriasAdiantamento13";
import { BlocoDocumentosFeriasRh } from "../../pages/ponto/solicitacaoUi";

const br = (iso: string) => iso.split("-").reverse().join("/");

interface Pendente {
  id: string;
  dias: number;
  periodo: { inicio: string; fim: string };
  justificativa: string;
  porNome: string;
}

type Acao =
  | { tipo: "cancelar"; ordem: number; texto: string }
  | { tipo: "alterar"; ordem: number; dias: number; texto: string }
  | { tipo: "reagendar"; pendenteId: string; dias: number; texto: string };

const campo: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "7px 9px",
  border: "1px solid rgba(122,30,38,0.2)",
  borderRadius: "var(--radius-md)",
  fontFamily: "inherit",
  fontSize: 12.5,
  background: "#fff"
};

/**
 * Férias aprovadas, um cartão por período: datas, situação, Aviso e Recibo e as ações do RH
 * (alterar e cancelar só nos não iniciados; reagendar os dias cancelados).
 */
export function PeriodosFeriasRh({
  solicitacao,
  funcionarioId,
  token,
  onAtualizado
}: {
  solicitacao: {
    id: string;
    tipo: string;
    status?: string;
    metadados?: Record<string, unknown> | null;
  };
  funcionarioId: string;
  token: string;
  onAtualizado: () => void;
}) {
  const meta = solicitacao.metadados ?? null;
  const hoje = hojeBrasiliaISO();
  const pendentes = Array.isArray(meta?.periodosPendentes)
    ? (meta!.periodosPendentes as Pendente[])
    : [];
  const [acao, setAcao] = useState<Acao | null>(null);
  const [linhas, setLinhas] = useState<
    Array<{ inicio: string; fim: string; adiantamento13?: boolean }>
  >([]);
  const [justificativa, setJustificativa] = useState("");
  const [comFluxo, setComFluxo] = useState(false);
  const [ignorarVedacao, setIgnorarVedacao] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");

  function abrir(a: Acao) {
    setAcao(a);
    setLinhas([{ inicio: "", fim: "" }]);
    setJustificativa("");
    setComFluxo(false);
    setIgnorarVedacao(false);
    setErro("");
    setOk("");
  }

  /* Adiantamento do 13º: o período já marcado segue se não é o que está sendo alterado. */
  const marcadoOrig = meta?.adiantamento13Periodo as { inicio: string; fim: string } | undefined;
  const marcadoMantido =
    !!marcadoOrig &&
    !!acao &&
    periodosDeFerias(meta).some(
      (p) =>
        p.inicio === marcadoOrig.inicio &&
        p.fim === marcadoOrig.fim &&
        !(acao.tipo === "alterar" && p.ordem === acao.ordem)
    );
  const marcadoNovo = marcadoMantido
    ? undefined
    : linhas.find((l) => l.adiantamento13 && periodoPodeAdiantar13(l.inicio, l.fim));

  const informados = linhas.reduce(
    (s, l) => s + (l.inicio && l.fim ? Math.max(0, diasCorridos(l.inicio, l.fim)) : 0),
    0
  );
  const justOk = justificativa.trim().length >= 10;
  const podeGravar =
    !!acao &&
    justOk &&
    (acao.tipo === "cancelar" ||
      (linhas.every((l) => l.inicio && l.fim && l.inicio > hoje) && informados === acao.dias));

  async function gravar() {
    if (!acao || !podeGravar) return;
    setEnviando(true);
    setErro("");
    const base = `/auditoria/rh/funcionarios/${funcionarioId}/ferias/${solicitacao.id}`;
    try {
      if (acao.tipo === "cancelar") {
        await api.post(
          `${base}/periodos/${acao.ordem}/cancelar`,
          { justificativa: justificativa.trim() },
          token
        );
        setOk("Período cancelado. Os dias ficam a reagendar; funcionário e RH foram avisados.");
      } else {
        await api.post(
          `${base}/reprogramar`,
          {
            ...(acao.tipo === "alterar" ? { ordem: acao.ordem } : { pendenteId: acao.pendenteId }),
            periodos: linhas.map(({ inicio, fim }) => ({ inicio, fim })),
            ...(marcadoNovo
              ? { adiantamento13Periodo: { inicio: marcadoNovo.inicio, fim: marcadoNovo.fim } }
              : {}),
            justificativa: justificativa.trim(),
            comFluxo,
            ignorarVedacao
          },
          token
        );
        setOk(
          comFluxo
            ? "Mudança enviada ao fluxo (chefe e RH). A programação atual vale até a aprovação."
            : "Mudança aplicada. Envie o Aviso e o Recibo dos novos períodos."
        );
      }
      setAcao(null);
      onAtualizado();
    } catch (e) {
      setErro((e as Error).message || "Não foi possível gravar.");
    } finally {
      setEnviando(false);
    }
  }

  const linha: React.CSSProperties = {
    display: "flex",
    gap: 8,
    alignItems: "center",
    flexWrap: "wrap",
    fontSize: 12.5
  };

  const formulario = acao && (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 8,
        marginTop: 8,
        padding: "10px 12px",
        border: "1px solid rgba(122,30,38,0.25)",
        borderRadius: "var(--radius-md)",
        background: "rgba(122,30,38,0.03)"
      }}
    >
      <strong style={{ fontSize: 12.5, color: "var(--burgundy-600)" }}>
        {acao.tipo === "cancelar"
          ? "Cancelar este período"
          : acao.tipo === "alterar"
            ? "Alterar este período"
            : "Reagendar"}{" "}
        — {acao.texto}
      </strong>
      {acao.tipo === "cancelar" ? (
        <p style={{ margin: 0, fontSize: 12, color: "var(--ink-600)" }}>
          O período sai das férias e os dias ficam “a reagendar”, com alerta semanal ao funcionário
          e ao RH até haver nova data.
        </p>
      ) : (
        <>
          {linhas.map((l, i) => (
            <div
              key={i}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr auto auto auto",
                gap: 8,
                alignItems: "center"
              }}
            >
              {(["inicio", "fim"] as const).map((k) => (
                <input
                  key={k}
                  type="date"
                  aria-label={k === "inicio" ? "Início" : "Fim"}
                  style={campo}
                  value={l[k]}
                  onChange={(e) =>
                    setLinhas((ls) =>
                      ls.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x))
                    )
                  }
                />
              ))}
              <CampoAdiantamento13
                semRotulo
                marcado={!!l.adiantamento13}
                motivo={
                  marcadoMantido
                    ? "O adiantamento do 13º já está marcado em outro período."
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
                  setLinhas((ls) =>
                    ls.map((x, j) => ({ ...x, adiantamento13: j === i ? v : false }))
                  )
                }
                estiloCampo={campo}
              />
              <span style={{ fontSize: 12.5, minWidth: 34 }}>
                {l.inicio && l.fim ? `${diasCorridos(l.inicio, l.fim)}d` : "—"}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Remover período"
                disabled={linhas.length === 1}
                onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}
              >
                −
              </button>
            </div>
          ))}
          <div style={{ ...linha, justifyContent: "space-between" }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setLinhas((ls) => [...ls, { inicio: "", fim: "" }])}
            >
              + Dividir em mais um período
            </button>
            <span style={{ color: informados === acao.dias ? "var(--green)" : "var(--red)" }}>
              {informados} de {acao.dias} dias
            </span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(
              [
                [false, "Vale na hora", "funcionário e chefe são avisados"],
                [true, "Com aprovação", "chefe e RH aprovam; a data atual vale até lá"]
              ] as const
            ).map(([fluxo, titulo, desc]) => (
              <button
                key={String(fluxo)}
                type="button"
                onClick={() => setComFluxo(fluxo)}
                style={{
                  flex: "1 1 200px",
                  textAlign: "left",
                  padding: "7px 10px",
                  borderRadius: "var(--radius-md)",
                  cursor: "pointer",
                  border: `1.5px solid ${comFluxo === fluxo ? "var(--burgundy-600)" : "rgba(0,0,0,0.12)"}`,
                  background: comFluxo === fluxo ? "rgba(122,30,38,0.05)" : "#fff",
                  fontSize: 12
                }}
              >
                <strong>{titulo}</strong>
                <br />
                <span style={{ color: "var(--ink-500)" }}>{desc}</span>
              </button>
            ))}
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5 }}>
            <input
              type="checkbox"
              style={{ marginTop: 2 }}
              checked={ignorarVedacao}
              onChange={(e) => setIgnorarVedacao(e.target.checked)}
            />
            <span>
              <strong>Permitir começar perto de feriado ou fim de semana</strong>
              <br />
              <span style={{ color: "var(--ink-500)", fontSize: 12 }}>
                Pela regra do ACT, as férias não podem começar nos dias que antecedem feriado ou
                repouso semanal (fim de semana), nem em dia sem expediente. Marque só para liberar
                essa data em caráter excepcional e explique o motivo na justificativa.
              </span>
            </span>
          </label>
        </>
      )}
      <textarea
        rows={2}
        style={campo}
        value={justificativa}
        onChange={(e) => setJustificativa(e.target.value)}
        placeholder="Justificativa do RH (obrigatória, mín. 10 caracteres)"
      />
      {erro && <p style={{ margin: 0, fontSize: 12.5, color: "var(--red)" }}>{erro}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!podeGravar || enviando}
          onClick={() => void gravar()}
        >
          {enviando
            ? "Gravando…"
            : acao.tipo === "cancelar"
              ? "Confirmar cancelamento"
              : "Confirmar"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={enviando}
          onClick={() => setAcao(null)}
        >
          Voltar
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {ok && <p style={{ margin: 0, fontSize: 12.5, color: "var(--green)" }}>✓ {ok}</p>}
      <BlocoDocumentosFeriasRh
        s={solicitacao}
        onAtualizado={onAtualizado}
        acoesPeriodo={(p) => {
          if (p.inicio <= hoje) {
            return (
              <span style={{ fontSize: 11.5, color: "var(--ink-500)" }}>
                Sem alteração: período já iniciado
              </span>
            );
          }
          const dias = diasCorridos(p.inicio, p.fim);
          const texto = `${br(p.inicio)} a ${br(p.fim)} (${dias} dias)`;
          return (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => abrir({ tipo: "alterar", ordem: p.ordem, dias, texto })}
              >
                Alterar período
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: "var(--red)", borderColor: "rgba(200,57,63,0.35)" }}
                onClick={() => abrir({ tipo: "cancelar", ordem: p.ordem, texto })}
              >
                Cancelar período
              </button>
            </>
          );
        }}
        abaixoPeriodo={(ordem) =>
          acao && acao.tipo !== "reagendar" && acao.ordem === ordem ? formulario : null
        }
        rodape={pendentes.map((p) => {
          const texto = `${p.dias} dias (cancelado: ${br(p.periodo.inicio)} a ${br(p.periodo.fim)})`;
          return (
            <div
              key={p.id}
              style={{
                padding: "8px 12px",
                border: "1px dashed rgba(185,28,28,0.45)",
                borderRadius: "var(--radius-md)",
                background: "rgba(185,28,28,0.03)"
              }}
            >
              <div style={linha}>
                <strong>A reagendar</strong>
                <span title={`${p.porNome}: ${p.justificativa}`}>{texto}</span>
                <span style={{ flex: 1 }} />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    abrir({ tipo: "reagendar", pendenteId: p.id, dias: p.dias, texto })
                  }
                >
                  Reagendar
                </button>
              </div>
              {acao?.tipo === "reagendar" && acao.pendenteId === p.id && formulario}
            </div>
          );
        })}
      />
    </div>
  );
}

interface Evento {
  em: string;
  solicitacaoId: string;
  ciclo: number | null;
  titulo: string;
  quem: string | null;
  detalhe: string | null;
}

/** Tudo o que aconteceu com as férias do funcionário, em ordem (rastreabilidade). */
export function LinhaDoTempoFerias({
  funcionarioId,
  token,
  versao
}: {
  funcionarioId: string;
  token: string;
  /** Muda quando algo é gravado: recarrega. */
  versao: unknown;
}) {
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let ativo = true;
    api
      .get<Evento[]>(`/auditoria/rh/funcionarios/${funcionarioId}/ferias/linha-do-tempo`, token)
      .then((r) => ativo && (setEventos(r ?? []), setErro("")))
      .catch((e) => ativo && setErro((e as Error).message));
    return () => {
      ativo = false;
    };
  }, [funcionarioId, token, versao]);

  return (
    <details>
      <summary
        style={{
          cursor: "pointer",
          fontSize: 12,
          fontWeight: 700,
          color: "var(--ink-500)",
          textTransform: "uppercase",
          letterSpacing: "0.06em"
        }}
      >
        Linha do tempo das férias ({eventos?.length ?? 0})
      </summary>
      {erro && <p style={{ fontSize: 12.5, color: "var(--red)" }}>{erro}</p>}
      <ol style={{ margin: "8px 0 0", paddingLeft: 18, display: "grid", gap: 8 }}>
        {(eventos ?? []).map((e, i) => (
          <li key={i} style={{ fontSize: 12.5, color: "var(--ink-700)" }}>
            <strong>{new Date(e.em).toLocaleString("pt-BR")}</strong> — {e.titulo}
            {e.quem ? ` · ${e.quem}` : ""}
            {e.ciclo != null ? ` · ciclo ${e.ciclo}` : ""}
            {e.detalhe && <div style={{ color: "var(--ink-500)" }}>{e.detalhe}</div>}
          </li>
        ))}
      </ol>
    </details>
  );
}
