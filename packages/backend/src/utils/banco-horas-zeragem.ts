/** Saldo zerado na virada de um ciclo do banco de horas (data-marco), dentro de um intervalo. */
export interface ZeragemBanco {
  /** Dia da virada (1º dia do ciclo novo), AAAA-MM-DD. */
  data: string;
  /** Saldo do ciclo que fechou; sai do acumulado. */
  saldoZeradoMinutos: number;
}

/**
 * Viradas de ciclo dentro do intervalo. `ciclos` em ordem, com o saldo no fim de cada um. Com elas a
 * conta fecha: acumulado anterior + saldo do intervalo − saldos zerados = acumulado final.
 */
export function zeragensNoIntervalo(
  ciclos: Array<{ inicio: string; saldoFinalMinutos: number }>,
  inicioIso: string,
  fimIso: string
): ZeragemBanco[] {
  return ciclos
    .slice(1)
    .map((c, i) => ({ data: c.inicio, saldoZeradoMinutos: ciclos[i].saldoFinalMinutos }))
    .filter((z) => z.data >= inicioIso && z.data <= fimIso && z.saldoZeradoMinutos !== 0);
}
