/**
 * Inconsistências de ponto em um período, para a lista de funcionários da Auditoria: dias que pedem
 * ação do RH (sem registro, sem entrada/saída, intervalo ou pausa sem retorno). Função pura; datas
 * civis AAAA-MM-DD. Não calcula horas nem altera o banco de horas.
 */
export type MotivoInconsistencia =
  | "SEM_REGISTRO"
  | "SEM_ENTRADA"
  | "SEM_SAIDA"
  | "INTERVALO_ABERTO"
  | "PAUSA_ABERTA";

export interface DiaInconsistente {
  dia: string;
  motivos: MotivoInconsistencia[];
}

export interface SituacaoDia {
  /** Há obrigação de registrar (categoria, admissão, cessão). Sem obrigação, nada é apontado. */
  obrigado: boolean;
  /** Dia em que se espera presença: útil, sem feriado integral nem afastamento de dia inteiro. */
  esperado: boolean;
  /** Atestado/abono de parte do dia: o ciclo pode ficar legitimamente incompleto. */
  parcial: boolean;
}

export function inconsistenciasDoDia(
  tipos: string[],
  situacao: SituacaoDia
): MotivoInconsistencia[] {
  if (!situacao.obrigado) return [];
  if (!tipos.length) return situacao.esperado ? ["SEM_REGISTRO"] : [];
  if (situacao.parcial) return [];
  const qtd = (t: string) => tipos.filter((x) => x === t).length;
  const motivos: MotivoInconsistencia[] = [];
  if (!qtd("ENTRADA")) motivos.push("SEM_ENTRADA");
  else if (!qtd("SAIDA")) motivos.push("SEM_SAIDA");
  if (qtd("INICIO_INTERVALO") > qtd("FIM_INTERVALO")) motivos.push("INTERVALO_ABERTO");
  if (qtd("INTERROMPER_EXPEDIENTE") > qtd("REINICIAR_EXPEDIENTE")) motivos.push("PAUSA_ABERTA");
  return motivos;
}

/** Dias do intervalo (inclusive), em ordem. */
export function diasDoIntervalo(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  const d = new Date(`${inicio}T12:00:00Z`);
  while (dias.length < 400) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > fim) break;
    dias.push(iso);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dias;
}
