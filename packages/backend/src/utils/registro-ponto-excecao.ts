import { dataCivilValida } from "./assessor-historico";

/**
 * Exceção do Comissionado: "registra ponto" por período (início e fim opcionais).
 * Funções PURAS. O campo registroPontoObrigatorio do cadastro guarda só o que vale HOJE
 * (true dentro do período, null fora); as datas guardam o agendamento.
 */
export interface ExcecaoRegistroPonto {
  /** AAAA-MM-DD; sem início informado, vale a partir de hoje. */
  inicio: string | null;
  /** AAAA-MM-DD; null = sem data de fim. */
  fim: string | null;
  /** O período cobre o dia de referência. */
  efetivo: boolean;
}

/** Dentro do período [inicio, fim] (fim ausente = sem término)? */
export function excecaoVigenteEm(
  dia: string,
  inicio: string | null | undefined,
  fim: string | null | undefined
): boolean {
  if (inicio && dia < inicio) return false;
  if (fim && dia > fim) return false;
  return true;
}

/** Valida e resolve a exceção. Retorna `erro` com mensagem pronta para 400. */
export function resolverExcecaoRegistroPonto(input: {
  marcado: boolean;
  inicio?: string | null;
  fim?: string | null;
  hoje: string;
}): { erro: string } | ExcecaoRegistroPonto {
  if (!input.marcado) return { inicio: null, fim: null, efetivo: false };
  const inicio = input.inicio || null;
  const fim = input.fim || null;
  if (inicio && !dataCivilValida(inicio))
    return { erro: "Data de início do registro de ponto inválida." };
  if (fim && !dataCivilValida(fim)) return { erro: "Data de fim do registro de ponto inválida." };
  const inicioFinal = inicio ?? input.hoje;
  if (fim && fim < inicioFinal) {
    return { erro: "A data de fim do registro de ponto não pode ser anterior ao início." };
  }
  return {
    inicio: inicioFinal,
    fim,
    efetivo: excecaoVigenteEm(input.hoje, inicioFinal, fim)
  };
}
