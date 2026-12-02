/**
 * Benefício da lactante (CLT art. 396). Espelho de backend/src/utils/lactante.ts — mantenha os
 * dois iguais. A lei não fixa início nem duração: ambos são informados por funcionária.
 */
export type UnidadeLactante = "MESES" | "DIAS";

export const ROTULO_LACTANTE = "Art. 396, CLT";
export const GENERO_LACTANTE = "Feminino";

export interface VigenciaLactante {
  inicio: string;
  fim: string;
  minutosDia: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function somarDias(dia: string, delta: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m - 1, d + delta)));
}

function somarMeses(dia: string, meses: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return iso(alvo);
}

/** Último dia do benefício (inclusive): início + duração; a prorrogação posterior estende o fim. */
export function fimDoBeneficioLactante(input: {
  inicio: string;
  duracao: number;
  unidade: UnidadeLactante;
  prorrogadoAte?: string | null;
}): string {
  const base =
    input.unidade === "DIAS"
      ? somarDias(input.inicio, input.duracao - 1)
      : somarDias(somarMeses(input.inicio, input.duracao), -1);
  return input.prorrogadoAte && input.prorrogadoAte > base ? input.prorrogadoAte : base;
}

/** O benefício toca o intervalo [de, ate] (mês exibido)? */
export function lactanteTocaPeriodo(
  v: VigenciaLactante | null | undefined,
  de: string,
  ate: string
): boolean {
  return !!v && v.minutosDia > 0 && v.inicio <= ate && v.fim >= de;
}

export const fmtDataBrLactante = (isoDia: string) => isoDia.split("-").reverse().join("/");
