/**
 * Programação de férias (planejamento do RH): uma linha por programação, só com o que ainda vai
 * acontecer. O "período" é o que está em andamento ou o próximo; os demais vêm depois dele. Período
 * encerrado sai daqui (o histórico fica no Controle por ciclo). Função pura.
 */
import { periodosDeFerias } from "./ferias-documentos";
import { situacoesAdiantamento13, type PeriodoComAd13 } from "./ferias-adiantamento13";
import { pendentesDe, type PeriodoCivil } from "./ferias-periodos";
import { diasCorridos, somarDiasIso } from "./ferias-regras";

export interface LinhaProgramacaoFerias {
  funcionarioId: string;
  solicitacaoId: string;
  ciclo: number | null;
  /** AAAA-MM do início do período (agrupamento por mês; vazio se só há dias a reagendar). */
  mes: string;
  /** Período em andamento ou o próximo (null: só restam dias a reagendar). */
  primeiro: PeriodoCivil | null;
  /** O período já começou (férias em gozo hoje). */
  emAndamento: boolean;
  /** Períodos seguintes, em ordem. */
  demais: PeriodoCivil[];
  /** Dias depois do período (inclui os cancelados a reagendar). */
  diasRestantes: number;
  diasAReagendar: number;
  /** Prazo de pagamento vigente: o definido pelo RH ou, sem ele, o legal. */
  prazoPagamento: string | null;
  /** CLT art. 145: pagar até 2 dias antes do início. */
  prazoLegal: string | null;
  /** O RH definiu o prazo (campo de planejamento). */
  prazoAjustado: boolean;
  /** Dias ainda por usufruir: o período + os restantes. */
  numeroDias: number;
  abono: boolean;
  adiantamento13: boolean | null;
  /** Situação do 13º em cada período ainda por vir (`ordem` = número do período no ciclo). */
  adiantamento13Periodos: Array<PeriodoComAd13 & { ordem: number }>;
  emAnalise: boolean;
}

const chave = (p: PeriodoCivil) => `${p.inicio}|${p.fim}`;

/** Períodos de férias que ainda não terminaram, em ordem. */
export function periodosPorVir(meta: Record<string, unknown>, hojeIso: string): PeriodoCivil[] {
  return periodosDeFerias(meta)
    .filter((p) => p.fim >= hojeIso)
    .map(({ inicio, fim }) => ({ inicio, fim }));
}

/** Identifica o período a que o prazo de pagamento definido pelo RH pertence. */
export const chavePrazo = chave;

export function montarProgramacaoFerias(
  solicitacoes: Array<{ id: string; funcionarioId: string; status: string; metadados: unknown }>,
  hojeIso: string
): LinhaProgramacaoFerias[] {
  /* Pedido de mudança em análise não duplica a linha da programação que continua valendo. */
  const aprovadas = new Set(solicitacoes.filter((s) => s.status === "APROVADA").map((s) => s.id));
  const linhas: LinhaProgramacaoFerias[] = [];
  for (const s of solicitacoes) {
    const m = (s.metadados ?? {}) as Record<string, unknown>;
    if (s.status !== "APROVADA" && aprovadas.has(String(m.alteracaoDeId ?? ""))) continue;
    const todos = periodosDeFerias(m).map(({ inicio, fim }) => ({ inicio, fim }));
    const porVir = periodosPorVir(m, hojeIso);
    const aReagendar = pendentesDe(m).reduce((t, p) => t + p.dias, 0);
    if (!porVir.length && !aReagendar) continue;
    const primeiro = porVir[0] ?? null;
    const demais = porVir.slice(1);
    const dias = porVir.reduce((t, p) => t + diasCorridos(p.inicio, p.fim), 0);
    const diasPrimeiro = primeiro ? diasCorridos(primeiro.inicio, primeiro.fim) : 0;
    const prazoLegal = primeiro ? somarDiasIso(primeiro.inicio, -2) : null;
    /* O prazo definido vale para o período em que foi definido (registro antigo: o 1º do ciclo). */
    const plano = m.planejamento as { prazoPagamento?: string; periodo?: string } | undefined;
    const doPeriodo =
      !!primeiro &&
      (plano?.periodo
        ? plano.periodo === chave(primeiro)
        : !!todos[0] && chave(todos[0]) === chave(primeiro));
    const definido = doPeriodo ? plano?.prazoPagamento : undefined;
    linhas.push({
      funcionarioId: s.funcionarioId,
      solicitacaoId: s.id,
      ciclo: m.cicloNumero == null ? null : Number(m.cicloNumero),
      mes: primeiro?.inicio.slice(0, 7) ?? "",
      primeiro,
      emAndamento: !!primeiro && primeiro.inicio <= hojeIso,
      demais,
      diasRestantes: dias - diasPrimeiro + aReagendar,
      diasAReagendar: aReagendar,
      prazoPagamento: definido ?? prazoLegal,
      prazoLegal,
      prazoAjustado: !!definido,
      numeroDias: dias + aReagendar,
      abono: Number(m.diasVendidos ?? 0) > 0,
      adiantamento13: typeof m.adiantamento13 === "boolean" ? m.adiantamento13 : null,
      adiantamento13Periodos: situacoesAdiantamento13(m, todos)
        .map((p, i) => ({ ...p, ordem: i + 1 }))
        .filter((p) => p.fim >= hojeIso),
      emAnalise: s.status !== "APROVADA"
    });
  }
  return linhas.sort((a, b) =>
    (a.primeiro?.inicio ?? "9999").localeCompare(b.primeiro?.inicio ?? "9999")
  );
}
