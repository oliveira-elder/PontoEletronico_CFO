import { ForbiddenException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { dataCivilISO } from "./horario-brasilia";

/** Retorna YYYY-MM-DD do go-live, ou null se ainda em fase de teste. */
export async function getDataInicioProducao(prisma: PrismaService): Promise<string | null> {
  const cfg = await prisma.configuracaoSistema.findUnique({
    where: { id: "singleton" },
    select: { dataInicioProducao: true }
  });
  return cfg?.dataInicioProducao ? dataCivilISO(cfg.dataInicioProducao) : null;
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

/** Soma meses a um AAAA-MM. */
export function somarMesesAAAAMM(mes: string, delta: number): string {
  const [a, m] = mes.split("-").map(Number);
  const t = a * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

/** Faixa de meses aceita para o go-live: do mês atual até 2 meses antes (nunca futuro). */
export function faixaMesStart(hojeIso: string): { min: string; max: string } {
  const atual = hojeIso.slice(0, 7);
  return { min: somarMesesAAAAMM(atual, -MESES_RETROATIVOS_START), max: atual };
}

/** Mensagem de erro se o mês não pode ser go-live (null = ok). */
export function erroMesStart(mes: string, hojeIso: string): string | null {
  const { min, max } = faixaMesStart(hojeIso);
  if (mes > max) {
    return "O mês do Start não pode ser futuro: um go-live adiante bloquearia o histórico do mês atual.";
  }
  if (mes < min) {
    return `O mês do Start deve ser o atual ou até ${MESES_RETROATIVOS_START} meses antes (a partir de ${min}).`;
  }
  return null;
}
