/**
 * Linha do tempo das férias de um funcionário, montada de TODAS as solicitações (inclusive canceladas
 * e rejeitadas): quem fez o quê, quando e por quê. Função pura.
 */
import { dispensaDoPeriodo, documentosDoPeriodo, periodosDeFerias } from "./ferias-documentos";
import { historicoDe, type PeriodoCivil } from "./ferias-periodos";

export interface EventoFerias {
  em: string;
  solicitacaoId: string;
  ciclo: number | null;
  titulo: string;
  quem: string | null;
  detalhe: string | null;
}

export interface SolicitacaoLinhaDoTempo {
  id: string;
  status: string;
  metadados: unknown;
  createdAt: Date;
  gestorUserId?: string | null;
  gestorObservacao?: string | null;
  gestorResolvidoEm?: Date | null;
  rhUserId?: string | null;
  rhObservacao?: string | null;
  rhResolvidoEm?: Date | null;
}

const br = (iso: string) => iso.split("-").reverse().join("/");
const textoPeriodos = (ps: PeriodoCivil[]) =>
  ps.length ? ps.map((p) => `${br(p.inicio)} a ${br(p.fim)}`).join("; ") : "nenhum";
const junta = (...partes: Array<string | null | undefined>) =>
  partes.filter(Boolean).join(" · ") || null;

const ACAO = { CANCELADO: "cancelado", ALTERADO: "alterado", REAGENDADO: "reagendado" } as const;

export function montarLinhaDoTempoFerias(
  solicitacoes: SolicitacaoLinhaDoTempo[],
  nomes: Map<string, string>,
  funcionarioNome: string
): EventoFerias[] {
  const eventos: EventoFerias[] = [];
  /* O histórico de períodos é herdado pela solicitação seguinte: não repetir. */
  const vistos = new Set<string>();

  for (const s of solicitacoes) {
    const m = (s.metadados ?? {}) as Record<string, unknown>;
    const ciclo = m.cicloNumero == null ? null : Number(m.cicloNumero);
    const periodos = periodosDeFerias(m);
    const add = (
      em: unknown,
      titulo: string,
      quem: string | null | undefined,
      detalhe: string | null = null
    ) => {
      const data = em instanceof Date ? em : em ? new Date(String(em)) : null;
      if (!data || Number.isNaN(data.getTime())) return;
      eventos.push({
        em: data.toISOString(),
        solicitacaoId: s.id,
        ciclo,
        titulo,
        quem: quem || null,
        detalhe
      });
    };

    const doRh = m.origem === "RH";
    const acao = String(m.acaoRh ?? "");
    add(
      s.createdAt,
      !doRh
        ? m.alteracaoDeId
          ? "Mudança pedida pelo funcionário"
          : "Férias pedidas pelo funcionário"
        : acao === "CONSOLIDADA"
          ? "Férias consolidadas pelo RH (formalizadas por outros meios)"
          : acao === "ALTERADA"
            ? "Reprogramação pelo RH (com fluxo)"
            : "Férias programadas pelo RH",
      doRh ? (m.rhNome as string) : funcionarioNome,
      junta(
        `Períodos: ${textoPeriodos(periodos)}`,
        m.justificativaRh ? `Justificativa: ${m.justificativaRh}` : null
      )
    );

    const aceite = m.aceite as { por?: string; nome?: string; em?: string } | undefined;
    if (aceite?.em) {
      add(
        aceite.em,
        aceite.por === "GERENTE_RH" ? "Aceite do Chefe de RH" : "Aceite do chefe imediato",
        aceite.nome
      );
    } else if (s.gestorResolvidoEm) {
      add(
        s.gestorResolvidoEm,
        s.status === "REJEITADA_GESTOR" ? "Recusada pelo chefe" : "Analisada pelo chefe",
        nomes.get(s.gestorUserId ?? ""),
        s.gestorObservacao ?? null
      );
    }

    const canc = m.canceladaPorRh as
      | { motivo?: string; nome?: string; em?: string; justificativa?: string }
      | undefined;
    if (s.rhResolvidoEm && !canc && (s.status === "APROVADA" || s.status === "REJEITADA_RH")) {
      add(
        s.rhResolvidoEm,
        s.status === "APROVADA" ? "Férias aprovadas" : "Rejeitadas pelo RH",
        nomes.get(s.rhUserId ?? ""),
        s.rhObservacao ?? null
      );
    }
    if (canc?.em) {
      add(
        canc.em,
        canc.motivo === "SUBSTITUIDA"
          ? "Pedido substituído pelo RH"
          : canc.motivo === "ALTERADA"
            ? "Programação alterada pelo RH"
            : "Férias canceladas pelo RH",
        canc.nome,
        canc.justificativa ? `Justificativa: ${canc.justificativa}` : null
      );
    }

    const plano = m.planejamento as
      | { prazoPagamento?: string; porNome?: string; em?: string }
      | undefined;
    if (plano?.em) {
      add(
        plano.em,
        plano.prazoPagamento
          ? `Prazo de pagamento definido para ${br(plano.prazoPagamento)}`
          : "Prazo de pagamento voltou ao cálculo legal",
        plano.porNome
      );
    }

    for (const h of historicoDe(m)) {
      const chave = `${h.em}|${h.acao}|${textoPeriodos(h.antes)}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      add(
        h.em,
        `Período ${ACAO[h.acao]} ${h.papel === "RH" ? "pelo RH" : "pelo funcionário"}` +
          (h.acao === "CANCELADO"
            ? ""
            : h.comFluxo
              ? " (com fluxo)"
              : " (sem fluxo, valeu na hora)"),
        h.porNome,
        junta(
          `Antes: ${textoPeriodos(h.antes)}`,
          h.acao === "CANCELADO" ? "Dias a reagendar" : `Depois: ${textoPeriodos(h.depois)}`,
          h.justificativa ? `Justificativa: ${h.justificativa}` : null,
          h.documentosArquivados?.length
            ? `${h.documentosArquivados.length} documento(s) arquivado(s)`
            : null
        )
      );
    }

    for (const p of periodos) {
      const rotulo = `${p.ordem}º período (${br(p.inicio)} a ${br(p.fim)})`;
      const dispensa = dispensaDoPeriodo(m, p.ordem);
      if (dispensa?.em) {
        const chave = `dispensa|${p.inicio}|${p.fim}|${dispensa.em}`;
        if (!vistos.has(chave)) {
          vistos.add(chave);
          add(
            dispensa.em,
            `Documentos dispensados — ${rotulo}`,
            dispensa.porNome,
            dispensa.observacao
          );
        }
      }
      const docs = documentosDoPeriodo<{
        tipo: string;
        rotulo?: string;
        url?: string;
        urlAssinado?: string;
        enviadoEm?: string;
        assinatura?: { nome?: string; em?: string };
        rejeicao?: { nome?: string; em?: string; justificativa?: string };
      }>(m, p.ordem);
      for (const d of docs) {
        const chave = `doc|${d.url ?? `${p.inicio}|${d.tipo}|${d.enviadoEm}`}`;
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        const nomeDoc = d.rotulo ?? d.tipo;
        add(d.enviadoEm, `${nomeDoc} enviado para assinatura — ${rotulo}`, null);
        add(d.assinatura?.em, `${nomeDoc} assinado — ${rotulo}`, d.assinatura?.nome);
        add(
          d.rejeicao?.em,
          `${nomeDoc} rejeitado — ${rotulo}`,
          d.rejeicao?.nome,
          d.rejeicao?.justificativa ?? null
        );
      }
    }
  }

  return eventos.sort((a, b) => (a.em < b.em ? -1 : a.em > b.em ? 1 : 0));
}
