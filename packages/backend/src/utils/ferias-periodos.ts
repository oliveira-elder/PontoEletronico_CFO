/**
 * Férias por período: o que pode mudar, como redividir, cancelar e reagendar sem perder o que já foi
 * feito. Funções PURAS (datas civis AAAA-MM-DD de Brasília). Documentos, dispensas e controles são
 * indexados pela ORDEM do período; como a ordem muda quando as datas mudam, tudo é remapeado pela
 * identidade do período (início|fim).
 */
import { ajustarAdiantamento13AoRemontar } from "./ferias-adiantamento13";
import { dispensaDoPeriodo, documentosDoPeriodo, periodosDeFerias } from "./ferias-documentos";
import { rodadasDe, situacaoDaRodada, type RodadaFeriasMeta } from "./ferias-rodadas";
import { diasCorridos } from "./ferias-regras";
import { fimDiaCivilBrasilia, intervaloDiaBrasilia } from "./horario-brasilia";

export interface PeriodoCivil {
  inicio: string;
  fim: string;
}

export interface PendenteReagendar {
  id: string;
  dias: number;
  canceladoEm: string;
  porNome: string;
  justificativa: string;
  periodo: PeriodoCivil;
  ultimoAlertaEm?: string;
}

export type AcaoPeriodo = "CANCELADO" | "ALTERADO" | "REAGENDADO";

export interface HistoricoPeriodo {
  em: string;
  porNome: string;
  papel: "RH" | "FUNCIONARIO";
  acao: AcaoPeriodo;
  antes: PeriodoCivil[];
  depois: PeriodoCivil[];
  justificativa?: string;
  comFluxo?: boolean;
  /** Aviso/Recibo do período que deixou de existir (nada é apagado). */
  documentosArquivados?: unknown[];
}

export type SituacaoPeriodo = "USUFRUIDO" | "EM_ANDAMENTO" | "PROGRAMADO";

type Meta = Record<string, unknown>;

export const chavePeriodo = (p: PeriodoCivil) => `${p.inicio}|${p.fim}`;

export function situacaoPeriodo(p: PeriodoCivil, hojeIso: string): SituacaoPeriodo {
  if (p.fim < hojeIso) return "USUFRUIDO";
  return p.inicio <= hojeIso ? "EM_ANDAMENTO" : "PROGRAMADO";
}

/** Só período que ainda não começou pode ser alterado, cancelado ou reagendado. */
export const podeMexerNoPeriodo = (p: PeriodoCivil, hojeIso: string) => p.inicio > hojeIso;

export function pendentesDe(meta: Meta | null | undefined): PendenteReagendar[] {
  return Array.isArray(meta?.periodosPendentes)
    ? (meta!.periodosPendentes as PendenteReagendar[])
    : [];
}

export function historicoDe(meta: Meta | null | undefined): HistoricoPeriodo[] {
  return Array.isArray(meta?.historicoPeriodos)
    ? (meta!.historicoPeriodos as HistoricoPeriodo[])
    : [];
}

/** Há o que reagendar ou mudar? Tudo usufruído/em andamento e sem pendência = não. */
export function temPeriodoMutavel(meta: Meta | null | undefined, hojeIso: string): boolean {
  return (
    pendentesDe(meta).length > 0 ||
    periodosDeFerias(meta).some((p) => podeMexerNoPeriodo(p, hojeIso))
  );
}

/** Períodos iniciados da solicitação original que a nova lista mudou ou removeu (não pode haver). */
export function iniciadosAlterados(
  metaOriginal: Meta,
  novos: PeriodoCivil[],
  hojeIso: string
): PeriodoCivil[] {
  const chaves = new Set(novos.map(chavePeriodo));
  return periodosDeFerias(metaOriginal).filter(
    (p) => !podeMexerNoPeriodo(p, hojeIso) && !chaves.has(chavePeriodo(p))
  );
}

/**
 * Reconstrói os metadados para a nova lista de períodos: totais, datas no formato da solicitação e
 * remapeamento (por início|fim) de documentos, rodadas, dispensas e controles. Devolve também os
 * documentos dos períodos que deixaram de existir, para arquivar no histórico.
 */
export function remontarPeriodos(
  metaOriginal: Meta,
  novos: PeriodoCivil[]
): { meta: Meta; documentosArquivados: unknown[]; removidos: PeriodoCivil[] } {
  const antigos = periodosDeFerias(metaOriginal);
  const rodadasAntigas = rodadasDe(metaOriginal);
  const controleAntigo = (metaOriginal.controlePeriodos ?? {}) as Record<string, unknown>;
  const porChave = new Map(
    antigos.map((p) => [
      chavePeriodo(p),
      {
        ordem: p.ordem,
        documentos: documentosDoPeriodo(metaOriginal, p.ordem) as unknown[],
        rodada: rodadasAntigas[String(p.ordem)] as RodadaFeriasMeta | undefined,
        dispensa: dispensaDoPeriodo(metaOriginal, p.ordem),
        controle: controleAntigo[String(p.ordem)]
      }
    ])
  );

  const ordenados = [...novos].sort((a, b) => (a.inicio < b.inicio ? -1 : 1));
  const rodadas: Record<string, unknown> = {};
  const dispensas: Record<string, unknown> = {};
  const controle: Record<string, unknown> = {};
  let documentosPrimeiro: unknown[] = [];
  ordenados.forEach((p, i) => {
    const ordem = i + 1;
    const antigo = porChave.get(chavePeriodo(p));
    if (!antigo) return;
    if (antigo.dispensa) dispensas[String(ordem)] = antigo.dispensa;
    if (antigo.controle) controle[String(ordem)] = antigo.controle;
    if (ordem === 1) documentosPrimeiro = antigo.documentos;
    else if (antigo.documentos.length) {
      const docs = antigo.documentos as Array<{
        tipo: string;
        urlAssinado?: string;
        rejeicao?: unknown;
      }>;
      rodadas[String(ordem)] = {
        ...(antigo.rodada ?? {}),
        ordem,
        inicio: p.inicio,
        fim: p.fim,
        documentos: docs,
        situacao: situacaoDaRodada(docs)
      };
    }
  });

  const chavesNovas = new Set(ordenados.map(chavePeriodo));
  const removidos = antigos.filter((p) => !chavesNovas.has(chavePeriodo(p)));
  const documentosArquivados = removidos.flatMap((p) => porChave.get(chavePeriodo(p))!.documentos);

  const periodos = ordenados.map((p) => ({
    dataInicio: intervaloDiaBrasilia(p.inicio).inicio.toISOString(),
    dataFim: fimDiaCivilBrasilia(p.fim).toISOString(),
    dias: diasCorridos(p.inicio, p.fim)
  }));
  const totalDiasGozo = periodos.reduce((s, p) => s + p.dias, 0);

  const meta: Meta = {
    ...metaOriginal,
    periodos,
    totalDiasGozo,
    totalDias: totalDiasGozo + Number(metaOriginal.diasVendidos ?? 0),
    dispensaDocumentos: dispensas,
    rodadasFerias: rodadas,
    controlePeriodos: controle,
    documentosFerias: documentosPrimeiro
  };
  if (!documentosPrimeiro.length) delete meta.documentosFerias;
  /* Assinatura/rejeição do Aviso pertencem ao 1º período: só ficam se ele for o mesmo. */
  const mesmoPrimeiro =
    !!antigos[0] && !!ordenados[0] && chavePeriodo(antigos[0]) === chavePeriodo(ordenados[0]);
  if (!mesmoPrimeiro) {
    delete meta.assinaturaFerias;
    delete meta.rejeicaoDocumentoFerias;
  }
  /* O prazo de pagamento planejado é de um período (registro antigo: o 1º): sai se ele mudar. */
  const periodoPrazo = (metaOriginal.planejamento as { periodo?: string } | undefined)?.periodo;
  if (periodoPrazo ? !chavesNovas.has(periodoPrazo) : !mesmoPrimeiro) delete meta.planejamento;
  return {
    meta: ajustarAdiantamento13AoRemontar(meta, ordenados) as Meta,
    documentosArquivados,
    removidos
  };
}

/** Marcas de aprovação/autoria que NÃO passam para a nova solicitação. */
const MARCAS_DA_SOLICITACAO = [
  "origem",
  "acaoRh",
  "rhNome",
  "rhAutorUserId",
  "justificativaRh",
  "criadaPorRh",
  "aprovadaSemFluxo",
  "aceite",
  "canceladaPorRh",
  "semChefe",
  "ignorouVedacao",
  "alteracaoDeId",
  "reagendarPendenteId"
];

/**
 * Metadados da NOVA solicitação (mudança com fluxo): períodos inalterados levam documentos,
 * assinaturas, dispensas e histórico. Período já iniciado sem dispensa fica marcado como tratado na
 * programação anterior, para a aprovação não exigir um Aviso que já não cabe.
 */
export function herdarPeriodos(
  metaOriginal: Meta,
  novos: PeriodoCivil[],
  hojeIso: string
): { meta: Meta; documentosArquivados: unknown[]; removidos: PeriodoCivil[] } {
  const r = remontarPeriodos(metaOriginal, novos);
  const meta: Meta = { ...r.meta };
  for (const k of MARCAS_DA_SOLICITACAO) delete meta[k];
  const dispensas = { ...((meta.dispensaDocumentos ?? {}) as Record<string, unknown>) };
  for (const p of periodosDeFerias(meta)) {
    if (!podeMexerNoPeriodo(p, hojeIso) && !dispensas[String(p.ordem)]) {
      dispensas[String(p.ordem)] = {
        observacao: "Documentos tratados na programação anterior.",
        porNome: null,
        em: new Date().toISOString()
      };
    }
  }
  meta.dispensaDocumentos = dispensas;
  return { ...r, meta };
}
