/**
 * Alerta de banco de horas vencendo: há saldo positivo no ciclo atual e a próxima zeragem cai nos
 * próximos `janelaDias` dias (datas civis AAAA-MM-DD). Devolve os dias que faltam, ou null.
 */
export function diasParaZeragemComSaldo(
  saldoMinutos: number,
  proximaZeragem: string | null,
  hojeIso: string,
  janelaDias = 31
): number | null {
  if (!proximaZeragem || saldoMinutos <= 0) return null;
  const dias = Math.round(
    (Date.parse(`${proximaZeragem}T12:00:00Z`) - Date.parse(`${hojeIso}T12:00:00Z`)) / 86400000
  );
  return dias >= 1 && dias <= janelaDias ? dias : null;
}
