/**
 * Adiantamento da 1ª parcela do 13º salário (Lei 4.749) pedido junto às férias: vale para UM período
 * (ou um, ou outro — nunca dois), e só para período inteiro dentro da janela de 01/01 a 21/05 de
 * qualquer ano. Funções puras; datas civis AAAA-MM-DD.
 */
export const JANELA_ADIANTAMENTO13 = { inicio: "01-01", fim: "05-21" } as const;

export const MSG_JANELA_ADIANTAMENTO13 =
  "O adiantamento do 13º só pode ser indicado em período que comece e termine entre 01/01 e 21/05 do mesmo ano, e em apenas um período.";

export interface PeriodoAd13 {
  inicio: string;
  fim: string;
}

type Meta = Record<string, unknown> | null | undefined;

const chave = (p: PeriodoAd13) => `${p.inicio}|${p.fim}`;

/** O período cabe inteiro na janela (mesmo ano, de 01/01 a 21/05)? */
export function periodoPodeAdiantar13(inicio: string, fim: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim)) return false;
  if (inicio.slice(0, 4) !== fim.slice(0, 4) || fim < inicio) return false;
  const { inicio: j0, fim: j1 } = JANELA_ADIANTAMENTO13;
  return inicio.slice(5) >= j0 && fim.slice(5) <= j1;
}

/** Período marcado para o adiantamento, gravado na solicitação (null = nenhum). */
export function periodoDoAdiantamento13(meta: Meta): PeriodoAd13 | null {
  const p = meta?.adiantamento13Periodo as { inicio?: string; fim?: string } | undefined;
  return p?.inicio && p?.fim ? { inicio: String(p.inicio), fim: String(p.fim) } : null;
}

function civil(p: unknown, paraCivil: (s: string) => string): PeriodoAd13 | null {
  if (!p || typeof p !== "object") return null;
  const o = p as Record<string, unknown>;
  const inicio = paraCivil(String(o.inicio ?? o.dataInicio ?? ""));
  const fim = paraCivil(String(o.fim ?? o.dataFim ?? ""));
  return inicio && fim ? { inicio, fim } : null;
}

/**
 * Valida o pedido de adiantamento contra os períodos informados e devolve os campos a gravar:
 * `adiantamento13Periodo` + `adiantamento13: true`, ou só `adiantamento13: false`, ou nada.
 */
export function resolverAdiantamento13(entrada: {
  adiantamento13?: unknown;
  periodo?: unknown;
  periodos: PeriodoAd13[];
  paraCivil?: (s: string) => string;
}): { erro: string | null; campos: Record<string, unknown> } {
  const paraCivil = entrada.paraCivil ?? ((s: string) => s.slice(0, 10));
  const periodo = civil(entrada.periodo, paraCivil);
  if (periodo) {
    if (!entrada.periodos.some((p) => chave(p) === chave(periodo))) {
      return {
        erro: "O adiantamento do 13º deve indicar um dos períodos informados.",
        campos: {}
      };
    }
    if (!periodoPodeAdiantar13(periodo.inicio, periodo.fim)) {
      return { erro: MSG_JANELA_ADIANTAMENTO13, campos: {} };
    }
    return { erro: null, campos: { adiantamento13: true, adiantamento13Periodo: periodo } };
  }
  if (entrada.adiantamento13 === true) {
    return { erro: "Indique em qual período será o adiantamento do 13º.", campos: {} };
  }
  if (entrada.adiantamento13 === false) return { erro: null, campos: { adiantamento13: false } };
  return { erro: null, campos: {} };
}

/** Período marcado deixou de existir: a solicitação fica sem adiantamento ("Não"). */
export function ajustarAdiantamento13AoRemontar(meta: Meta, periodos: PeriodoAd13[]): Meta {
  const marcado = periodoDoAdiantamento13(meta);
  if (!marcado || periodos.some((p) => chave(p) === chave(marcado))) return meta;
  const resto = { ...(meta ?? {}) };
  delete resto.adiantamento13Periodo;
  resto.adiantamento13 = false;
  return resto;
}

/**
 * Troca o período do adiantamento nos metadados (null = sem adiantamento), conferindo contra os
 * períodos da solicitação. `undefined` não muda nada.
 */
export function aplicarAdiantamento13(
  meta: Meta,
  periodo: unknown,
  periodos: PeriodoAd13[]
): { erro: string | null; meta: Meta } {
  if (periodo === undefined) return { erro: null, meta };
  const base = { ...(meta ?? {}) };
  delete base.adiantamento13Periodo;
  delete base.adiantamento13;
  if (periodo === null) return { erro: null, meta: base };
  const r = resolverAdiantamento13({ periodo, periodos });
  return r.erro ? { erro: r.erro, meta } : { erro: null, meta: { ...base, ...r.campos } };
}

export type SituacaoAd13 = "SIM" | "NAO" | "A_DEFINIR" | "NAO_INFORMADO";

export interface PeriodoComAd13 extends PeriodoAd13 {
  situacao: SituacaoAd13;
}

/**
 * Situação do adiantamento do 13º em cada período. Registro antigo só tem "Sim"/"Não" geral: no "Sim",
 * vale o único período que cabe na janela; havendo mais de um (ou nenhum), fica "a definir". Sem
 * nenhuma informação, o período fora da janela é "Não" (a regra não permite).
 */
export function situacoesAdiantamento13(meta: Meta, periodos: PeriodoAd13[]): PeriodoComAd13[] {
  const marcado = periodoDoAdiantamento13(meta);
  const elegiveis = periodos.filter((p) => periodoPodeAdiantar13(p.inicio, p.fim));
  const geral = meta?.adiantamento13;
  const escolhido =
    periodos.find((p) => !!marcado && chave(p) === chave(marcado)) ??
    (geral === true && elegiveis.length === 1 ? elegiveis[0] : undefined);
  const situacao = (p: PeriodoAd13): SituacaoAd13 => {
    if (escolhido) return chave(p) === chave(escolhido) ? "SIM" : "NAO";
    if (geral === false) return "NAO";
    if (geral === true) return !elegiveis.length || elegiveis.includes(p) ? "A_DEFINIR" : "NAO";
    return elegiveis.includes(p) ? "NAO_INFORMADO" : "NAO";
  };
  return periodos.map((p) => ({ inicio: p.inicio, fim: p.fim, situacao: situacao(p) }));
}
