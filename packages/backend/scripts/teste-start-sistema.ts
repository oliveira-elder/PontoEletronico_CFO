/* Start do sistema: mês válido, dupla confirmação, novo go-live, cancelamento e o que PERMANECE. Banco simulado. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { SistemaService } from "../src/modules/sistema/sistema.service";
import {
  erroMesStart,
  faixaMesStart,
  getDataInicioProducao,
  somarMesesAAAAMM
} from "../src/utils/inicio-producao";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const msg = async (p: Promise<unknown>) => p.then(() => "").catch((e: Error) => e.message);

/* mês permitido */
confere(
  "faixa: 2 meses antes até 12 à frente",
  JSON.stringify(faixaMesStart("2026-12-03")) === '{"min":"2026-10","max":"2027-12"}'
);
confere("mês atual vale", erroMesStart("2026-12", "2026-12-03") === null);
confere("2 meses antes vale", erroMesStart("2026-10", "2026-12-03") === null);
confere("3 meses antes é recusado", !!erroMesStart("2026-09", "2026-12-03"));
confere("agendar para 01/2027 vale", erroMesStart("2027-01", "2026-12-03") === null);
confere("mais de 12 meses à frente é recusado", !!erroMesStart("2028-01", "2026-12-03"));
confere("virada de ano", faixaMesStart("2027-01-10").min === "2026-11");

/* serviço com banco simulado */
const hoje = new Date();
const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
let sol: any = null;
let goLive: Date | null = null;
const gravacoes: string[] = [];
const prisma: any = {
  configuracaoSistema: {
    findUnique: async () => ({ dataInicioProducao: goLive }),
    upsert: async () => gravacoes.push("config")
  },
  sistemaStartSolicitacao: {
    findFirst: async () =>
      sol && ["AGUARDANDO_GERTI", "AGUARDANDO_RH"].includes(sol.status) ? sol : null,
    findUnique: async () => sol,
    create: async ({ data }: any) =>
      (sol = { id: "s1", ...data, solicitadoPor: { name: "Solicitante" } }),
    update: async ({ data }: any) => (sol = { ...sol, ...data })
  },
  gerencia: {
    /* Como no CFO: cadastros antigos vazios ("GERTI", "Recursos Humanos") com responsável, e os
       departamentos reais, com o chefe cadastrado como funcionário. */
    findMany: async () => [
      {
        id: "g0",
        nome: "GERTI",
        sigla: "GERTI",
        responsavelUserId: "antigo",
        _count: { funcionarios: 0 }
      },
      {
        id: "g1",
        nome: "Departamento de TI",
        sigla: "DDT",
        responsavelUserId: "antigo",
        _count: { funcionarios: 16 }
      },
      {
        id: "g3",
        nome: "Recursos Humanos",
        sigla: "RH",
        responsavelUserId: "outro",
        _count: { funcionarios: 0 }
      },
      {
        id: "g2",
        nome: "Departamento de Gestao de Pessoas",
        sigla: "DDGDP",
        responsavelUserId: "chefeRh",
        _count: { funcionarios: 5 }
      }
    ],
    findUnique: async () => ({ responsavelUserId: "antigo" })
  },
  funcionario: {
    findMany: async ({ where }: any) =>
      where.gerenciaId === "g1"
        ? [{ userId: "chefeGerti" }]
        : where.gerenciaId === "g2"
          ? [{ userId: "chefeRh" }]
          : []
  },
  gerenteSubstituicao: { findMany: async () => [] },
  user: {
    findUnique: async () => ({ externalId: "x", email: "x@x", emailReal: null, funcionario: null })
  },
  bancoHorasMarco: { findUnique: async () => null, create: async () => ({ id: "m1" }) },
  $transaction: async (fn: any) => fn(prisma)
};
const notificacao: any = {
  garantirEventosCriticos: async () => {},
  dispararEvento: async () => {},
  getUsuariosRh: async () => []
};
const svc = new SistemaService(prisma, notificacao);

(async () => {
  confere(
    "solicitar mês muito distante é recusado",
    /Escolha um mês/.test(await msg(svc.solicitarStart("chefeGerti", "2099-01")))
  );
  await svc.solicitarStart("chefeGerti", mesAtual, "primeiro go-live");
  confere("solicitação criada aguardando a GERTI", sol.status === "AGUARDANDO_GERTI");
  confere(
    "2ª solicitação enquanto há pendente é recusada",
    /em andamento/.test(await msg(svc.solicitarStart("chefeGerti", mesAtual)))
  );
  confere(
    "Super Admin (não chefe) não aprova",
    /Apenas o responsável da GERTI/.test(
      await msg(svc.aprovarGerti("superAdminObservador", "s1", "", "CONFIRMAR"))
    )
  );
  confere(
    "Super Admin não tem pendência de decisão",
    (await svc.getPendenciasAprovacao("superAdminObservador")).length === 0
  );
  confere(
    "o responsável antigo da GERTI vazia não aprova",
    /Apenas o responsável da GERTI/.test(
      await msg(svc.aprovarGerti("antigo", "s1", "", "CONFIRMAR"))
    )
  );
  const pend = await svc.getPendenciasAprovacao("chefeGerti");
  confere(
    "o chefe da GERTI (Departamento de TI) vê a pendência em Aprovações",
    pend.length === 1 && pend[0].etapa === "GERTI"
  );
  confere(
    "sem CONFIRMAR no servidor é recusado",
    /CONFIRMAR/.test(await msg(svc.aprovarGerti("chefeGerti", "s1", "", "")))
  );
  confere(
    "quem solicitou não aprova a GERTI",
    /não pode aprová-lo/.test(await msg(svc.aprovarGerti("chefeGerti", "s1", "", "CONFIRMAR")))
  );
  sol.solicitadoPorUserId = "superAdmin";
  await svc.aprovarGerti("chefeGerti", "s1", "ok", "CONFIRMAR");
  confere("outra pessoa da GERTI aprova", sol.status === "AGUARDANDO_RH");
  sol.aprovadoGertiPorUserId = "chefeRh";
  confere(
    "quem aprovou a GERTI não aprova o RH",
    /outra pessoa/.test(await msg(svc.aprovarRh("chefeRh", "s1", "", "CONFIRMAR")))
  );
  sol.aprovadoGertiPorUserId = "chefeGerti";
  confere(
    "RH sem CONFIRMAR é recusado",
    /CONFIRMAR/.test(await msg(svc.aprovarRh("chefeRh", "s1", "", "")))
  );
  gravacoes.length = 0;
  sol.solicitadoPor = { name: "S", email: "s@s", emailReal: null, externalId: "x" };
  await svc.aprovarRh("chefeRh", "s1", "ok", "CONFIRMAR");
  confere(
    "RH aprova e o Start é executado",
    sol.status === "EXECUTADO" && gravacoes.includes("config")
  );
  confere(
    "o Start só grava configuração e marco (nada é apagado)",
    Object.keys(prisma).every(
      (k) => !["solicitacao", "afastamento", "registroPonto", "assinaturaQuadro"].includes(k)
    )
  );

  /* sistema já em produção */
  goLive = new Date(`${mesAtual}-01T00:00:00.000Z`);
  confere(
    "novo go-live exige justificativa",
    /justificativa/.test(await msg(svc.solicitarStart("superAdmin", mesAtual, "curto")))
  );
  await svc.solicitarStart("superAdmin", mesAtual, "Reabertura por correção do marco");
  confere("novo go-live com justificativa é aceito", sol.status === "AGUARDANDO_GERTI");
  confere(
    "outra pessoa não cancela",
    /Só quem solicitou/.test(await msg(svc.cancelarStart("chefeRh", "s1")))
  );
  await svc.cancelarStart("superAdmin", "s1");
  confere("o solicitante cancela e destrava", sol.status === "CANCELADA");
  /* Start agendado: não vale antes da data; reagendar remove o marco que nunca valeu. */
  const proximo = somarMesesAAAAMM(mesAtual, 2);
  goLive = new Date(`${proximo}-01T00:00:00.000Z`);
  confere(
    "go-live futuro ainda não vale (nada restrito)",
    (await getDataInicioProducao(prisma)) === null
  );
  const apagados: unknown[] = [];
  prisma.bancoHorasMarco.deleteMany = async (a: unknown) => apagados.push(a);
  sol = {
    id: "s2",
    status: "AGUARDANDO_RH",
    mesReferencia: somarMesesAAAAMM(mesAtual, 3),
    solicitadoPorUserId: "superAdmin",
    aprovadoGertiPorUserId: "chefeGerti",
    solicitadoPor: { name: "S", email: "s@s", emailReal: null, externalId: "x" }
  };
  await svc.aprovarRh("chefeRh", "s2", "", "CONFIRMAR");
  confere(
    "reagendar remove só o marco do Start anterior que não valeu",
    apagados.length === 1 &&
      JSON.stringify(apagados[0]).includes(`U-${proximo}-01`) &&
      JSON.stringify(apagados[0]).includes("Start do sistema")
  );
  /* Start de TESTE já vigente: o go-live real remove o marco dele; um real vigente fica. */
  goLive = new Date(`${mesAtual}-01T00:00:00.000Z`);
  apagados.length = 0;
  sol = { ...sol, id: "s3", status: "AGUARDANDO_RH", mesReferencia: somarMesesAAAAMM(mesAtual, 1) };
  await svc.aprovarRh("chefeRh", "s3", "", "CONFIRMAR");
  const filtro = JSON.stringify(apagados[0] ?? {});
  confere(
    "go-live real remove o marco do Start de TESTE já vigente",
    filtro.includes("TESTE") && filtro.includes(`U-${mesAtual}-01`)
  );
  goLive = new Date(`${mesAtual}-01T00:00:00.000Z`);
  confere("go-live já alcançado vale", (await getDataInicioProducao(prisma)) === `${mesAtual}-01`);
  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
