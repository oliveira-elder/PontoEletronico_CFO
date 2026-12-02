/**
 * Abono do RH: tipo de dia configurado na aba Feriados que NÃO é feriado convencional.
 * O dia fica neutro no banco de horas para todos (mesmo com batidas), o registro de ponto
 * fica bloqueado e o status exibido nos históricos é exatamente o nome cadastrado.
 */
export const TIPO_ABONO = "ABONO";

export const TIPOS_FERIADO = ["NACIONAL", "DISTRITAL", "FACULTATIVO", "MANUAL", TIPO_ABONO];

/**
 * Abono do RH de dia INTEIRO (neutro para todos). O abono parcial (com marco de horário) NÃO entra
 * aqui: segue a apuração proporcional do período abonado, como o antigo "feriado parcial".
 */
export function ehDiaAbonado(
  f: { tipo?: string | null; marcoHorario?: string | null } | null | undefined
): boolean {
  return f?.tipo === TIPO_ABONO && !f?.marcoHorario;
}

export function ehAbonoParcial(
  f: { tipo?: string | null; marcoHorario?: string | null } | null | undefined
): boolean {
  return f?.tipo === TIPO_ABONO && !!f?.marcoHorario;
}

/** Rótulo do dia parcial: "Abono parcial: nome (após 12:00)" ou "Feriado parcial: nome (…)". */
export function rotuloDiaParcial(f: {
  nome: string;
  tipo?: string | null;
  marcoHorario?: string | null;
  marcoLado?: string | null;
}): string {
  const periodo = `${f.marcoLado === "ANTES" ? "até" : "após"} ${f.marcoHorario}`;
  return `${f.tipo === TIPO_ABONO ? "Abono parcial" : "Feriado parcial"}: ${f.nome} (${periodo})`;
}

/** Rótulo do dia nos históricos: abono → o nome puro; feriado → "Feriado: nome". */
export function rotuloFeriado(f: { nome: string; tipo?: string | null }): string {
  return ehDiaAbonado(f) ? f.nome : `Feriado: ${f.nome}`;
}
