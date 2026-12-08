import { ForbiddenException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { dataCivilISO, hojeBrasiliaISO } from "./horario-brasilia";

/**
 * Go-live JÁ VIGENTE (AAAA-MM-DD), ou null se ainda em fase de teste. Um Start agendado para o
 * futuro só passa a valer na data: até lá nada é restrito nem muda.
 */
export async function getDataInicioProducao(prisma: PrismaService): Promise<string | null> {
  const cfg = await prisma.configuracaoSistema.findUnique({
    where: { id: "singleton" },
    select: { dataInicioProducao: true }
  });
  const data = cfg?.dataInicioProducao ? dataCivilISO(cfg.dataInicioProducao) : null;
  return data && data <= hojeBrasiliaISO() ? data : null;
}

/**
 * Bloqueia acesso a meses anteriores ao go-live para quem não é Super Admin.
 * @param mesAnoPrefixo YYYY-MM do período solicitado
 */
export function assertMesAposGoLive(opts: {
  mesAnoPrefixo: string;
  dataInicioProducao: string | null;
  isSuperAdmin: boolean;
  contexto?: string;
}): { periodoTeste: boolean } {
  const { mesAnoPrefixo, dataInicioProducao, isSuperAdmin, contexto } = opts;
  if (!dataInicioProducao) return { periodoTeste: false };

  const goLiveMes = dataInicioProducao.slice(0, 7);
  if (mesAnoPrefixo >= goLiveMes) return { periodoTeste: false };

  if (isSuperAdmin) return { periodoTeste: true };

  throw new ForbiddenException(
    contexto
      ? `${contexto}: o período ${mesAnoPrefixo} é anterior ao go-live (${goLiveMes}) e só pode ser consultado por Super Administrador.`
      : `Período ${mesAnoPrefixo} anterior ao início de produção (${goLiveMes}). Acesso restrito a Super Administrador.`
  );
}

/** Para ranges diários: retorna o piso efetivo (max entre pedido e go-live). */
export function pisoHistoricoEfetivo(
  dataInicioDesejada: string,
  dataInicioProducao: string | null,
  isSuperAdmin: boolean
): string {
  if (!dataInicioProducao || isSuperAdmin) return dataInicioDesejada;
  return dataInicioDesejada < dataInicioProducao ? dataInicioProducao : dataInicioDesejada;
}

/** Quantos meses antes do atual o go-live ainda pode ser escolhido. */
export const MESES_RETROATIVOS_START = 2;
/** Até quantos meses à frente o Start pode ser agendado. */
export const MESES_AGENDAMENTO_START = 12;

/** Soma meses a um AAAA-MM. */
export function somarMesesAAAAMM(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Faixa de meses aceita: de 2 meses antes do atual até 12 meses à frente (agendamento). */
export function faixaMesStart(hojeIso: string): { min: string; max: string } {
  const atual = hojeIso.slice(0, 7);
  return {
    min: somarMesesAAAAMM(atual, -MESES_RETROATIVOS_START),
    max: somarMesesAAAAMM(atual, MESES_AGENDAMENTO_START)
  };
}

/** Mensagem de erro se o mês não pode ser go-live (null = ok). */
export function erroMesStart(mes: string, hojeIso: string): string | null {
  const { min, max } = faixaMesStart(hojeIso);
  const br = (m: string) => m.split("-").reverse().join("/");
  return mes < min || mes > max
    ? `Escolha um mês entre ${br(min)} e ${br(max)} (mês futuro agenda o Start para o dia 1º dele).`
    : null;
}

/* ─── Indicadores (Dashboard, Painel de Demandas): só dados a partir do Start vigente ─── */

/** Início do período ajustado ao Start (AAAA-MM-DD): nada antes do go-live. */
export const pisoStart = (inicio: string, goLive: string | null): string =>
  goLive && inicio < goLive ? goLive : inicio;

/** Filtro de PeriodoPonto (mes/ano) a partir do mês do Start; sem Start, não filtra. */
export function periodoDesdeStart(goLive: string | null): {
  OR?: Array<{ ano: { gt: number } } | { ano: number; mes: { gte: number } }>;
} {
  if (!goLive) return {};
  const ano = Number(goLive.slice(0, 4));
  const mes = Number(goLive.slice(5, 7));
  return { OR: [{ ano: { gt: ano } }, { ano, mes: { gte: mes } }] };
}

/** Mês (AAAA-MM) é do período de produção (igual ou posterior ao mês do Start)? */
export const mesEmProducao = (mes: string, goLive: string | null): boolean =>
  !goLive || mes >= goLive.slice(0, 7);

/** Etapas em aberto de uma solicitação (filas de chefe/RH e contadores). */
export const STATUS_SOLICITACAO_ABERTOS = [
  "PENDENTE",
  "AGUARDANDO_RH",
  "AGUARDANDO_GESTOR_RH",
  "AGUARDANDO_DOCUMENTO_FUNCIONARIO",
  "DEVOLVIDA"
] as const;

/**
 * Filtro (Prisma, para usar em AND) que tira das filas e contagens as pendências do período de
 * teste: solicitação em aberto, criada antes do Start e que só trata de datas anteriores a ele.
 * Nada é apagado nem alterado. Fica: tudo que não está em aberto, o que foi criado a partir do
 * Start e o que trata de data a partir dele (ex.: férias futuras pedidas antes do Start).
 */
export function semPendenciaDeTeste(goLive: string | null): Record<string, unknown> {
  if (!goLive) return {};
  const desde = new Date(`${goLive}T00:00:00-03:00`);
  return {
    OR: [
      { status: { notIn: [...STATUS_SOLICITACAO_ABERTOS] } },
      { createdAt: { gte: desde } },
      { dataReferencia: { gte: desde } },
      { dataInicio: { gte: desde } },
      { dataFim: { gte: desde } }
    ]
  };
}
