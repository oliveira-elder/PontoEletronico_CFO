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
