/**
 * Espelho de `utils/ferias-adiantamento13` do backend: o adiantamento da 1ª parcela do 13º vale para
 * UM período, e só para o que começa e termina entre 01/01 e 21/05 do mesmo ano.
 */
export const TEXTO_JANELA_ADIANTAMENTO13 =
  "Só vale para período que comece e termine entre 01/01 e 21/05 do mesmo ano, e em apenas um período.";

export function periodoPodeAdiantar13(inicio: string, fim: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim)) return false;
  if (inicio.slice(0, 4) !== fim.slice(0, 4) || fim < inicio) return false;
  return inicio.slice(5) >= "01-01" && fim.slice(5) <= "05-21";
}

/** Por que o período não pode receber o adiantamento (null = pode). */
export function motivoSemAdiantamento13(
  inicio: string,
  fim: string,
  outroMarcado: boolean
): string | null {
  if (!inicio || !fim) return "Informe o início e o fim do período.";
  if (!periodoPodeAdiantar13(inicio, fim)) return "Período fora da janela de 01/01 a 21/05.";
  if (outroMarcado) return "O adiantamento já está marcado em outro período.";
  return null;
}

export type SituacaoAd13 = "SIM" | "NAO" | "A_DEFINIR" | "NAO_INFORMADO";
export interface PeriodoComAd13 {
  inicio: string;
  fim: string;
  situacao: SituacaoAd13;
}
export const ROTULO_AD13: Record<SituacaoAd13, string> = {
  SIM: "Sim",
  NAO: "Não",
  A_DEFINIR: "A definir",
  NAO_INFORMADO: "Não informado"
};
export const COR_AD13: Record<SituacaoAd13, string> = {
  SIM: "#2f7d4f",
  NAO: "var(--ink-700)",
  A_DEFINIR: "#8a6a00",
  NAO_INFORMADO: "var(--ink-500)"
};
