/* Dashboard e Painel de Demandas: indicadores só a partir do Start vigente (dados de teste ficam fora). */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { mesEmProducao, periodoDesdeStart, pisoStart } from "../src/utils/inicio-producao";
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

(async () => {
  confere(
    "piso: início antes do Start vira o Start",
    pisoStart("2026-11-08", "2026-12-07") === "2026-12-07"
  );
  confere(
    "piso: início depois do Start fica",
    pisoStart("2026-12-10", "2026-12-07") === "2026-12-10"
  );
  confere("piso: sem Start não mexe", pisoStart("2026-11-08", null) === "2026-11-08");
  confere("sem Start: períodos sem filtro", JSON.stringify(periodoDesdeStart(null)) === "{}");
  confere(
    "períodos a partir do mês do Start",
    JSON.stringify(periodoDesdeStart("2026-12-07")) ===
      JSON.stringify({ OR: [{ ano: { gt: 2026 } }, { ano: 2026, mes: { gte: 12 } }] })
  );
  confere(
    "mês em produção",
    mesEmProducao("2026-12", "2026-12-07") &&
      mesEmProducao("2027-01", "2026-12-07") &&
      !mesEmProducao("2026-11", "2026-12-07")
  );

  /* Série de atestados por mês: meses de teste saem e a busca começa no Start. */
  const svc: any = Object.create(AuditoriaService.prototype);
  let filtro: any = null;
  svc.prisma = {
    solicitacao: {
      findMany: async (a: any) => {
        filtro = a.where;
        return [{ createdAt: new Date("2026-12-08T15:00:00Z") }];
      }
    }
  };
  const serie = await svc.calcularAtestadosPorMes("2026-12-08", "2026-12-07");
  confere("série: só o mês do Start em diante", serie.length === 1 && serie[0].mes === "2026-12");
  confere("série: contagem do mês", serie[0].total === 1);
  confere(
    "série: busca começa no Start (07/12 00:00 Brasília)",
    filtro.createdAt.gte.toISOString() === "2026-12-07T03:00:00.000Z"
  );
  const semStart = await svc.calcularAtestadosPorMes("2026-12-08", null);
  confere("série sem Start: 12 meses", semStart.length === 12);

  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
