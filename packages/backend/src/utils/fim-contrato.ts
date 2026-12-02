/**
 * Fim de contrato (Estágio/Jovem Aprendiz): o aviso usa a data que ocorrer PRIMEIRO entre
 * o término do contrato/curso, o desligamento agendado e o fim da lotação. Funções PURAS.
 */
export type OrigemFimContrato = "CONTRATO" | "DESLIGAMENTO" | "LOTACAO";

export const ROTULO_ORIGEM_FIM_CONTRATO: Record<OrigemFimContrato, string> = {
  CONTRATO: "Término do contrato/curso",
  DESLIGAMENTO: "Desligamento agendado",
  LOTACAO: "Fim da lotação"
};

export interface DatasFimContrato {
  /** AAAA-MM-DD */
  contratoTermino?: string | null;
  dataDesligamento?: string | null;
  lotacaoTermino?: string | null;
}

/** A data futura (>= hoje) mais próxima entre as candidatas; empate segue a ordem contrato → desligamento → lotação. */
export function proximoFimContrato(
  datas: DatasFimContrato,
  hoje: string
): { data: string; origem: OrigemFimContrato } | null {
  const candidatas: Array<{ data: string; origem: OrigemFimContrato }> = [];
  if (datas.contratoTermino) candidatas.push({ data: datas.contratoTermino, origem: "CONTRATO" });
  if (datas.dataDesligamento) {
    candidatas.push({ data: datas.dataDesligamento, origem: "DESLIGAMENTO" });
  }
  if (datas.lotacaoTermino) candidatas.push({ data: datas.lotacaoTermino, origem: "LOTACAO" });
  const futuras = candidatas
    .filter((c) => c.data >= hoje)
    .sort((a, b) => a.data.localeCompare(b.data));
  return futuras[0] ?? null;
}
