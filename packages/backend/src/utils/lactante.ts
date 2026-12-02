import { dataCivilValida } from "./assessor-historico";

/**
 * Benefício da lactante (CLT art. 396): descansos especiais durante a jornada.
 * A lei não fixa início nem duração para o sistema: ambos são informados por funcionária.
 * Funções PURAS (espelhadas em web/src/utils/lactante.ts — mantenha as duas iguais).
 */
export type UnidadeLactante = "MESES" | "DIAS";

export const MINUTOS_LACTANTE_PADRAO = 60;
export const GENERO_LACTANTE = "Feminino";
export const ROTULO_LACTANTE = "Art. 396, CLT";

export interface VigenciaLactante {
  /** AAAA-MM-DD, primeiro dia do benefício. */
  inicio: string;
  /** AAAA-MM-DD, último dia do benefício (inclusive). */
  fim: string;
  /** Minutos por dia perdoados (2 descansos de 30 min = 60). */
  minutosDia: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function somarDias(dia: string, delta: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  return iso(new Date(Date.UTC(y, m - 1, d + delta)));
}

/** Soma meses civis: dia 31 + 1 mês cai no último dia do mês seguinte. */
function somarMeses(dia: string, meses: number): string {
  const [y, m, d] = dia.split("-").map(Number);
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return iso(alvo);
}

/**
 * Último dia do benefício: início + duração (meses civis ou dias), inclusive; a prorrogação
 * (§1º), se posterior, estende o fim.
 */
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

/** Vigência a partir dos campos gravados no funcionário (null = sem benefício). */
export function vigenciaLactanteDe(
  f: {
    lactante?: boolean | null;
    lactanteInicio?: string | null;
    lactanteDuracao?: number | null;
    lactanteDuracaoUnidade?: string | null;
    lactanteProrrogadoAte?: string | null;
  },
  minutosDia: number | null | undefined
): VigenciaLactante | null {
  if (!f.lactante || !f.lactanteInicio || !f.lactanteDuracao) return null;
  const unidade: UnidadeLactante = f.lactanteDuracaoUnidade === "DIAS" ? "DIAS" : "MESES";
  return {
    inicio: f.lactanteInicio,
    fim: fimDoBeneficioLactante({
      inicio: f.lactanteInicio,
      duracao: f.lactanteDuracao,
      unidade,
      prorrogadoAte: f.lactanteProrrogadoAte
    }),
    minutosDia: Math.max(0, minutosDia ?? MINUTOS_LACTANTE_PADRAO)
  };
}

export function lactanteVigenteEm(dia: string, v: VigenciaLactante | null | undefined): boolean {
  return !!v && v.minutosDia > 0 && dia >= v.inicio && dia <= v.fim;
}

/** O benefício toca o intervalo [de, ate] (mês exibido no histórico)? */
export function lactanteTocaPeriodo(
  v: VigenciaLactante | null | undefined,
  de: string,
  ate: string
): boolean {
  return !!v && v.minutosDia > 0 && v.inicio <= ate && v.fim >= de;
}

export interface ResultadoLactante {
  /** Saldo do dia já com o benefício. */
  saldoMin: number;
  /** Jornada esperada do dia já reduzida. */
  jornadaEsperadaMin: number;
  /** Minutos efetivamente perdoados (0 se não havia déficit). */
  perdoadoMin: number;
  /** O dia está dentro da vigência e tem jornada. */
  ativo: boolean;
}

/**
 * Aplica o benefício a um dia útil: a jornada esperada cai até `minutosDia`, e o benefício só
 * PERDOA déficit (almoço longo, saída antecipada, pausas, falta) — nunca cria crédito/hora
 * extra: jornada cheia sem pausa dá saldo 0, não +minutos. Hora extra real continua valendo.
 */
export function aplicarLactante(input: {
  dia: string;
  saldoSemMin: number;
  jornadaMin: number;
  vigencia: VigenciaLactante | null | undefined;
}): ResultadoLactante {
  const { dia, saldoSemMin, jornadaMin, vigencia } = input;
  if (!lactanteVigenteEm(dia, vigencia) || jornadaMin <= 0) {
    return { saldoMin: saldoSemMin, jornadaEsperadaMin: jornadaMin, perdoadoMin: 0, ativo: false };
  }
  const abatimento = Math.min(vigencia!.minutosDia, jornadaMin);
  const saldoMin = saldoSemMin >= 0 ? saldoSemMin : Math.min(0, saldoSemMin + abatimento);
  return {
    saldoMin,
    jornadaEsperadaMin: jornadaMin - abatimento,
    perdoadoMin: saldoMin - saldoSemMin,
    ativo: true
  };
}

export interface EntradaLactante {
  lactante?: boolean | null;
  genero?: string | null;
  nascimentoFilho?: string | null;
  inicio?: string | null;
  duracao?: number | string | null;
  unidade?: string | null;
  prorrogadoAte?: string | null;
  hoje: string;
  categoria?: string | null;
}

/** Valida o cadastro. Devolve `erro` (mensagem pronta para 400) ou os valores normalizados. */
export function validarLactante(e: EntradaLactante):
  | { erro: string }
  | {
      lactante: boolean;
      nascimentoFilho: string | null;
      inicio: string | null;
      duracao: number | null;
      unidade: UnidadeLactante | null;
      prorrogadoAte: string | null;
    } {
  if (!e.lactante) {
    return {
      lactante: false,
      nascimentoFilho: null,
      inicio: null,
      duracao: null,
      unidade: null,
      prorrogadoAte: null
    };
  }
  if (e.categoria === "ALTA_ADMINISTRACAO") {
    return { erro: "O benefício da lactante não se aplica à Alta Administração." };
  }
  if (e.genero !== GENERO_LACTANTE) {
    return {
      erro: "O benefício da lactante só pode ser concedido a funcionárias (sexo feminino)."
    };
  }
  if (!e.nascimentoFilho || !dataCivilValida(e.nascimentoFilho)) {
    return { erro: "Informe a data de nascimento do filho (lactante)." };
  }
  if (e.nascimentoFilho > e.hoje) {
    return { erro: "A data de nascimento do filho não pode ser futura." };
  }
  if (!e.inicio || !dataCivilValida(e.inicio)) {
    return { erro: "Informe a data de início do benefício da lactante." };
  }
  const duracao = Number(e.duracao);
  if (!Number.isInteger(duracao) || duracao < 1 || duracao > 3650) {
    return { erro: "Informe a duração do benefício da lactante (inteiro maior que zero)." };
  }
  const unidade: UnidadeLactante | null =
    e.unidade === "MESES" || e.unidade === "DIAS" ? e.unidade : null;
  if (!unidade) return { erro: "Informe a unidade da duração (meses ou dias)." };
  const prorrogadoAte = e.prorrogadoAte || null;
  if (prorrogadoAte) {
    if (!dataCivilValida(prorrogadoAte)) return { erro: "Data de prorrogação inválida." };
    const fim = fimDoBeneficioLactante({ inicio: e.inicio, duracao, unidade });
    if (prorrogadoAte <= fim) {
      return {
        erro: `A prorrogação deve ser posterior ao fim do benefício (${fim.split("-").reverse().join("/")}).`
      };
    }
  }
  return {
    lactante: true,
    nascimentoFilho: e.nascimentoFilho,
    inicio: e.inicio,
    duracao,
    unidade,
    prorrogadoAte
  };
}
