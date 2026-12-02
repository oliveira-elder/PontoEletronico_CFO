/** Férias por período: alterar, cancelar, reagendar e rastreabilidade. npx ts-node -P tsconfig.json --transpile-only scripts/teste-ferias-periodos.ts */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";
import { PontoService } from "../src/modules/ponto/ponto.service";
import { periodosDeFerias, documentosDoPeriodo } from "../src/utils/ferias-documentos";
import { remontarPeriodos, temPeriodoMutavel } from "../src/utils/ferias-periodos";
import { montarLinhaDoTempoFerias } from "../src/utils/ferias-linha-do-tempo";
import { somarDiasIso } from "../src/utils/ferias-regras";
import { hojeBrasiliaISO } from "../src/utils/horario-brasilia";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
const erro = async (f: () => unknown) => {
  try {
    await f();
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
const hoje = hojeBrasiliaISO();
const d = (n: number) => somarDiasIso(hoje, n);
const civil = (ini: number, fim: number) => ({ inicio: d(ini), fim: d(fim) });
const per = (ini: number, fim: number) => ({
  dataInicio: `${d(ini)}T03:00:00.000Z`,
  dataFim: `${d(fim)}T12:00:00.000Z`,
  dias: fim - ini + 1
});
/* 1º usufruído (15d), 2º futuro (5d), 3º futuro (10d). */
const base = () => ({
  cicloNumero: 1,
  diasVendidos: 0,
  totalDiasGozo: 30,
  periodos: [per(-40, -26), per(100, 104), per(200, 209)],
  dispensaDocumentos: { "1": { observacao: "papel" } },
  rodadasFerias: {
    "3": {
      ordem: 3,
      documentos: [{ tipo: "AVISO", url: "/a3", enviadoEm: new Date().toISOString() }]
    }
  }
});

(async () => {
  /* Puro: remapeia por identidade, não por ordem */
  const r = remontarPeriodos(base(), [civil(-40, -26), civil(200, 209), civil(300, 304)]);
  ok(
    "documento segue o período quando a ordem muda (3º vira 2º)",
    documentosDoPeriodo<any>(r.meta, 2)[0]?.url === "/a3" &&
      documentosDoPeriodo(r.meta, 3).length === 0
  );
  ok("dispensa do 1º preservada", !!(r.meta.dispensaDocumentos as any)["1"]);
  ok("período removido é informado", r.removidos.length === 1 && r.removidos[0].inicio === d(100));
  ok("totais recalculados", r.meta.totalDiasGozo === 30);
  ok("tudo usufruído: nada a mudar", !temPeriodoMutavel({ periodos: [per(-40, -26)] }, hoje));

  /* Serviço do RH */
  let sol: any;
  const criadas: any[] = [];
  const afast = { apagados: [] as any[], criados: [] as any[] };
  const eventos: Array<{ e: string; para: string[] }> = [];
  const tx: any = {
    solicitacao: {
      update: async ({ data }: any) => (sol = { ...sol, ...data }),
      create: async ({ data }: any) => (criadas.push(data), { id: "nova", ...data })
    },
    afastamento: {
      deleteMany: async ({ where }: any) => (afast.apagados.push(where), { count: 1 }),
      create: async ({ data }: any) => void afast.criados.push(data)
    }
  };
  const aud = Object.create(AuditoriaService.prototype) as any;
  aud.logger = { error: (m: string) => console.log("LOG", m) };
  aud.assertNaoEhProprioPorSub = async () => undefined;
  aud.etapaInicialFeriasRh = async () => ({
    status: "PENDENTE",
    aguardaChefe: true,
    semChefe: false
  });
  aud.notificarFeriasRh = async () => undefined;
  aud.prisma = {
    $transaction: async (f: any) => f(tx),
    solicitacao: {
      findFirst: async () => sol,
      findMany: async ({ where }: any) => (where?.metadados ? [] : [sol]),
      update: tx.solicitacao.update
    },
    funcionario: { findUnique: async () => ({ categoria: "CONCURSADO", user: { name: "Func" } }) },
    user: { findFirst: async () => ({ id: "u-rh", name: "Rita" }) }
  };
  aud.configSolicitacoesService = {
    getConfig: async () => ({
      feriasAntecedenciaMinDias: 30,
      feriasMinimoGrandePeriodo: 14,
      feriasMinimoOutrosPeriodos: 5,
      feriasMaxPeriodos: 3,
      feriasMaxDiasVenda: 10,
      feriasVedacaoPreFeriadoDias: 1
    })
  };
  aud.pontoService = {
    calendarioFerias: async () => ({
      diasUteis: [true, true, true, true, true, true, true],
      feriados: []
    })
  };
  aud.notificacaoService = {
    getUsuariosRh: async () => [{ externalId: "rh" }],
    getFuncionarioDestinatario: async () => ({ externalId: "func" }),
    getGestorDoFuncionario: async () => ({ externalId: "chefe" }),
    dispararEvento: async (e: string, _t: string, _m: string, para: any[]) =>
      void eventos.push({ e, para: para.map((x) => x.externalId) })
  };
  const nova = () => {
    sol = {
      id: "s1",
      funcionarioId: "f1",
      tipo: "FERIAS",
      status: "APROVADA",
      descricao: "x",
      apenasInformativo: false,
      metadados: base()
    };
    criadas.length = 0;
    eventos.length = 0;
    afast.apagados.length = 0;
    afast.criados.length = 0;
  };
  const just = "necessidade do serviço";

  nova();
  ok(
    "período usufruído não se cancela",
    /não pode ser cancelado/.test(
      await erro(() => aud.cancelarPeriodoFeriasRh("f1", "s1", 1, just, "rh"))
    )
  );
  ok(
    "cancelar exige justificativa",
    /justificativa/.test(await erro(() => aud.cancelarPeriodoFeriasRh("f1", "s1", 2, "oi", "rh")))
  );
  await aud.cancelarPeriodoFeriasRh("f1", "s1", 2, just, "rh");
  await new Promise((res) => setImmediate(res));
  const m = sol.metadados;
  ok(
    "cancelado vira pendência e sai do gozo",
    m.periodosPendentes.length === 1 &&
      m.periodosPendentes[0].dias === 5 &&
      m.totalDiasGozo === 25 &&
      periodosDeFerias(m).length === 2
  );
  ok(
    "só o afastamento do período cancelado é removido",
    afast.apagados.length === 1 && afast.criados.length === 0
  );
  ok(
    "alerta de reagendar vai ao funcionário e ao RH",
    eventos.some((x) => x.e === "FERIAS_REAGENDAR" && x.para.join() === "func,rh")
  );
  ok("histórico registra o cancelamento", m.historicoPeriodos[0].acao === "CANCELADO");

  eventos.length = 0;
  await aud.lembrarFeriasAReagendar();
  ok("no mesmo dia não relembra", eventos.length === 0);
  sol.metadados.periodosPendentes[0].ultimoAlertaEm = new Date(
    Date.now() - 8 * 86400000
  ).toISOString();
  await aud.lembrarFeriasAReagendar();
  ok("depois de 7 dias relembra", eventos.filter((x) => x.e === "FERIAS_REAGENDAR").length === 1);

  const pid = sol.metadados.periodosPendentes[0].id;
  ok(
    "reagendar exige a mesma quantidade de dias",
    /somar 5 dias/.test(
      await erro(() =>
        aud.reprogramarPeriodoFeriasRh(
          "f1",
          "s1",
          { pendenteId: pid, periodos: [civil(120, 129)], justificativa: just },
          "rh"
        )
      )
    )
  );
  await aud.reprogramarPeriodoFeriasRh(
    "f1",
    "s1",
    { pendenteId: pid, periodos: [civil(120, 124)], justificativa: just, ignorarVedacao: true },
    "rh"
  );
  ok(
    "reagendado sem fluxo vale na hora",
    sol.metadados.periodosPendentes.length === 0 &&
      sol.metadados.totalDiasGozo === 30 &&
      afast.criados.length === 1
  );

  nova();
  ok(
    "redividir respeita o mínimo por período",
    /mínimo de 5/.test(
      await erro(() =>
        aud.reprogramarPeriodoFeriasRh(
          "f1",
          "s1",
          {
            ordem: 3,
            periodos: [civil(200, 202), civil(220, 226)],
            justificativa: just,
            ignorarVedacao: true
          },
          "rh"
        )
      )
    )
  );
  ok(
    "período usufruído não se altera",
    /não pode ser alterado/.test(
      await erro(() =>
        aud.reprogramarPeriodoFeriasRh(
          "f1",
          "s1",
          { ordem: 1, periodos: [civil(50, 64)], justificativa: just },
          "rh"
        )
      )
    )
  );
  await aud.reprogramarPeriodoFeriasRh(
    "f1",
    "s1",
    {
      ordem: 3,
      periodos: [civil(250, 259)],
      justificativa: just,
      comFluxo: true,
      ignorarVedacao: true
    },
    "rh"
  );
  const n = criadas[0];
  ok(
    "com fluxo cria nova solicitação pendente",
    n.status === "PENDENTE" && n.metadados.alteracaoDeId === "s1"
  );
  ok(
    "com fluxo a atual não muda",
    sol.metadados.periodos.length === 3 && afast.apagados.length === 0
  );
  ok(
    "nova herda dispensa do usufruído e arquiva o documento do período trocado",
    !!n.metadados.dispensaDocumentos["1"] &&
      n.metadados.historicoPeriodos[0].documentosArquivados.length === 1
  );

  /* Funcionário */
  const ponto = Object.create(PontoService.prototype) as any;
  const pedido = (ps: Array<[number, number]>, extra: object = {}) =>
    ponto.reagendamentoDoFuncionario(
      base(),
      { periodos: ps.map(([a, b]) => per(a, b)), ...extra },
      "s1",
      "Func"
    );
  ok(
    "funcionário não muda período iniciado",
    /não pode ser alterado/.test(
      await erro(() =>
        pedido([
          [50, 64],
          [100, 104],
          [200, 209]
        ])
      )
    )
  );
  ok(
    "funcionário não reduz dias",
    /não muda/.test(
      await erro(() =>
        pedido([
          [-40, -26],
          [200, 209]
        ])
      )
    ) ||
      /Informe a nova data/.test(
        await erro(() =>
          pedido([
            [-40, -26],
            [200, 209]
          ])
        )
      )
  );
  const p = pedido([
    [-40, -26],
    [130, 134],
    [200, 209]
  ]);
  ok(
    "funcionário reagenda um período, com registro",
    p.historicoPeriodos[0].papel === "FUNCIONARIO" && p.alteracaoDeId === "s1" && !p.origem
  );
  ok(
    "tudo usufruído: reagendamento recusado",
    /não há o que reagendar/.test(
      await erro(() =>
        ponto.reagendamentoDoFuncionario(
          { periodos: [per(-40, -26)] },
          { periodos: [per(50, 64)] },
          "s1",
          "F"
        )
      )
    )
  );

  /* Linha do tempo */
  const linha = montarLinhaDoTempoFerias(
    [
      {
        id: "s1",
        status: "APROVADA",
        createdAt: new Date(Date.now() - 86400000),
        metadados: {
          ...base(),
          historicoPeriodos: [
            {
              em: new Date().toISOString(),
              porNome: "Rita",
              papel: "RH",
              acao: "CANCELADO",
              antes: [civil(100, 104)],
              depois: [],
              justificativa: just
            }
          ]
        }
      }
    ],
    new Map(),
    "Func"
  );
  ok(
    "linha do tempo traz pedido, documento e cancelamento",
    linha.some((e) => /pedidas/.test(e.titulo)) &&
      linha.some((e) => /enviado/.test(e.titulo)) &&
      linha.some((e) => /cancelado pelo RH/.test(e.titulo))
  );

  console.log(falhas ? `falhas=${falhas}` : "falhas=0");
  process.exit(falhas ? 1 : 0);
})();
