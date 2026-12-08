/* Pendências do período de teste (antes do Start) ficam fora das filas e contagens, sem apagar nada. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { semPendenciaDeTeste, STATUS_SOLICITACAO_ABERTOS } from "../src/utils/inicio-producao";
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";
import { PainelDemandasService } from "../src/modules/painel-demandas/painel-demandas.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

/* Avalia o filtro sobre uma solicitação em memória (só os operadores usados por ele). */
const passa = (f: any, s: any): boolean => {
  if (!f.OR) return true;
  return f.OR.some((c: any) => {
    const [campo, cond] = Object.entries(c)[0] as [string, any];
    if (cond.notIn) return !cond.notIn.includes(s[campo]);
    return s[campo] != null && s[campo] >= cond.gte;
  });
};
const d = (iso: string) => new Date(`${iso}T12:00:00-03:00`);

(async () => {
  const f = semPendenciaDeTeste("2026-12-07");
  confere("sem Start: nada é filtrado", JSON.stringify(semPendenciaDeTeste(null)) === "{}");
  confere(
    "todas as etapas em aberto (chefe, RH, chefe de RH, documento, devolvida)",
    [
      "PENDENTE",
      "AGUARDANDO_RH",
      "AGUARDANDO_GESTOR_RH",
      "AGUARDANDO_DOCUMENTO_FUNCIONARIO",
      "DEVOLVIDA"
    ].every((st) => (STATUS_SOLICITACAO_ABERTOS as readonly string[]).includes(st))
  );
  const teste = { status: "PENDENTE", createdAt: d("2026-11-20"), dataReferencia: d("2026-11-19") };
  confere("pendência de teste sai da fila", !passa(f, teste));
  for (const st of ["AGUARDANDO_RH", "AGUARDANDO_GESTOR_RH", "AGUARDANDO_DOCUMENTO_FUNCIONARIO"])
    confere(`pendência de teste em ${st} sai`, !passa(f, { ...teste, status: st }));
  confere("criada depois do Start fica", passa(f, { ...teste, createdAt: d("2026-12-07") }));
  confere(
    "férias futuras pedidas antes do Start ficam",
    passa(f, { ...teste, tipo: "FERIAS", dataInicio: d("2027-01-25"), dataFim: d("2027-02-13") })
  );
  confere("encerrada de teste continua no histórico", passa(f, { ...teste, status: "APROVADA" }));
  confere(
    "limite: 07/12 00:00 de Brasília conta como Start",
    passa(f, { ...teste, createdAt: new Date("2026-12-07T03:00:00Z") }) &&
      !passa(f, { ...teste, createdAt: new Date("2026-12-07T02:59:59Z") })
  );

  /* Filas e contagens usam o filtro; super administrador na Auditoria vê tudo. */
  const wheres: any[] = [];
  const prisma: any = {
    configuracaoSistema: {
      findUnique: async () => ({ dataInicioProducao: new Date("2026-12-07T12:00:00Z") })
    },
    solicitacao: {
      count: async (a: any) => (wheres.push(a.where), 0),
      findMany: async (a: any) => (wheres.push(a.where), [])
    },
    assinaturaQuadro: { findMany: async () => [] }
  };
  const tem = (w: any) => JSON.stringify(w ?? {}).includes('"notIn":["PENDENTE"');
  const svc: any = Object.create(AuditoriaService.prototype);
  svc.prisma = prisma;
  svc.getEquipeDoGestor = async () => [{ id: "f1" }];
  const roda = async (nome: string, fn: () => Promise<unknown>, espera: boolean) => {
    wheres.length = 0;
    try {
      await fn();
    } catch {
      /* o simulado não cobre o resto da rotina; basta a consulta das solicitações */
    }
    confere(nome, wheres.length > 0 && wheres.every((w) => tem(w) === espera));
  };
  await roda("fila do chefe filtra", () => svc.getSolicitacoesGestor("x", {}, true, true), true);
  await roda("fila do RH filtra", () => svc.getSolicitacoesParaRH({}), true);
  await roda("Auditoria (RH) filtra", () => svc.getSolicitacoes({ status: "PENDENTE" }), true);
  await roda(
    "Auditoria (super administrador) vê tudo",
    () => svc.getSolicitacoes({ status: "PENDENTE", verTeste: true }),
    false
  );
  const painel = new PainelDemandasService(prisma, {} as any);
  await roda("Painel de Demandas filtra", () => painel.painel(), true);

  console.log(`\nRESULTADO: ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})();
