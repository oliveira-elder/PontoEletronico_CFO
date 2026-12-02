/** Documentos de férias por período, dispensa e lembretes. npx ts-node -P tsconfig.json --transpile-only scripts/teste-ferias-documentos-periodos.ts */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";
import {
  dispensaDoPeriodo,
  documentosFaltantes,
  periodosDeFerias,
  precisaCobrarRh
} from "../src/utils/ferias-documentos";
import { periodosComRodada } from "../src/utils/ferias-rodadas";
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
const per = (ini: number, fim: number) => ({
  dataInicio: `${d(ini)}T03:00:00.000Z`,
  dataFim: `${d(fim)}T12:00:00.000Z`
});
const tres = { periodos: [per(-60, -46), per(20, 29), per(90, 94)] };

/* Puro */
const ps = periodosDeFerias(tres);
ok(
  "3 períodos = 6 documentos faltantes",
  ps.reduce((n, p) => n + documentosFaltantes(tres, p).length, 0) === 6
);
ok(
  "sem campo e sem consolidação: nada dispensado",
  ps.every((p) => !dispensaDoPeriodo(tres, p.ordem))
);
const antigo = {
  ...tres,
  acaoRh: "CONSOLIDADA",
  rhNome: "Rita",
  aprovadaSemFluxo: { em: new Date().toISOString(), justificativa: "papel arquivado" }
};
ok(
  "consolidação antiga: só o passado é dispensado",
  !!dispensaDoPeriodo(antigo, 1) && !dispensaDoPeriodo(antigo, 2) && !dispensaDoPeriodo(antigo, 3)
);
ok(
  "rodadas ignoram período dispensado",
  periodosComRodada({ ...tres, dispensaDocumentos: { "2": { observacao: "x" } } })
    .map((p) => p.ordem)
    .join() === "3"
);
ok("fora da janela não cobra", !precisaCobrarRh(null, d(90), d(90), hoje, 45));
ok("entrou na janela: cobra", precisaCobrarRh(null, d(40), d(40), hoje, 45));
ok("2 dias depois: não repete", !precisaCobrarRh(d(-2), d(40), d(40), hoje, 45));
ok("7 dias depois: repete", precisaCobrarRh(d(-7), d(40), d(40), hoje, 45));
ok("últimos 4 dias: diário", precisaCobrarRh(d(-1), d(3), d(3), hoje, 45));
ok("mesmo dia: nunca duas vezes", !precisaCobrarRh(hoje, d(3), d(3), hoje, 45));
ok(
  "vencido: semanal",
  !precisaCobrarRh(d(-3), d(-1), d(-1), hoje, 45) &&
    precisaCobrarRh(d(-7), d(-10), d(-10), hoje, 45)
);

/* Serviço */
const aud = Object.create(AuditoriaService.prototype) as any;
const rh = { userId: "u", nome: "Rita" };
const periodos = [
  { inicio: d(-60), fim: d(-46) },
  { inicio: d(20), fim: d(29) },
  { inicio: d(90), fim: d(94) }
];

(async () => {
  const e1 = await erro(() => aud.montarDispensasDocumentos(periodos, "", rh));
  ok("passado sem observação é recusado", /observações/.test(e1));
  const disp = aud.montarDispensasDocumentos(periodos, "assinado em papel", rh);
  ok("dispensa só o passado; futuros exigem", Object.keys(disp).join() === "1");
  ok(
    "só futuros: não pede observação",
    Object.keys(aud.montarDispensasDocumentos(periodos.slice(1), "", rh)).length === 0
  );
  const anterior = {
    periodos: [per(-60, -46)],
    dispensaDocumentos: { "1": { observacao: "antiga", porNome: "Outro" } }
  };
  ok(
    "alteração mantém dispensa de período idêntico sem nova observação",
    aud.montarDispensasDocumentos(periodos, "", rh, anterior)["1"].observacao === "antiga"
  );

  let sol: any = {
    id: "s1",
    funcionarioId: "f1",
    tipo: "FERIAS",
    status: "APROVADA",
    metadados: { ...tres, origem: "RH", acaoRh: "AGENDADA" }
  };
  aud.prisma = {
    solicitacao: {
      findUniqueOrThrow: async () => sol,
      update: async ({ data }: any) => (sol = { ...sol, ...data }),
      findMany: async () => [
        {
          ...sol,
          guiaMedicoUrl: null,
          documentoRetornoUrl: null,
          funcionario: { user: { name: "Func" } }
        }
      ]
    },
    user: { findFirst: async () => ({ id: "u", name: "Rita" }) }
  };
  aud.assertNaoEhProprioPorSub = async () => undefined;
  aud.logger = { error: (m: string) => console.log("LOG", m) };
  const e2 = await erro(() =>
    aud.dispensarDocumentosPeriodoFerias("s1", 2, "assinado em papel", "sub")
  );
  ok("período futuro nunca é dispensado", /futuro/.test(e2));
  await aud.dispensarDocumentosPeriodoFerias("s1", 1, "assinado em papel", "sub");
  ok("RH dispensa período passado (caso do anexo)", !!dispensaDoPeriodo(sol.metadados, 1));
  const sol2 = sol;
  sol = { ...sol, metadados: { ...tres, origem: "FUNCIONARIO" } };
  const e3 = await erro(() =>
    aud.dispensarDocumentosPeriodoFerias("s1", 1, "assinado em papel", "sub")
  );
  ok("pedido do funcionário não tem dispensa", /lançadas pelo RH/.test(e3));
  sol = sol2;

  /* Cron: avisos por período */
  const eventos: Array<{ e: string; titulo: string; para: string[] }> = [];
  aud.notificacaoService = {
    getUsuariosRh: async () => [{ externalId: "rh" }],
    getFuncionarioDestinatario: async () => ({ externalId: "func" }),
    getGestorDoFuncionario: async () => ({ externalId: "chefe" }),
    dispararEvento: async (e: string, titulo: string, _m: string, para: any[]) =>
      void eventos.push({ e, titulo, para: para.map((x) => x.externalId) })
  };
  aud.configSolicitacoesService = { getConfig: async () => ({ feriasRodadaAvisoDias: 45 }) };
  await aud.avisarRodadasFeriasPendentes();
  const info = eventos.filter((x) => x.e === "FERIAS_RH");
  const cobranca = eventos.filter((x) => x.e === "FERIAS_RODADA_PENDENTE_RH");
  ok(
    "aviso do período a funcionário e chefe (só o que está na janela)",
    info.length === 1 && info[0].para.join() === "func,chefe" && /2º período/.test(info[0].titulo)
  );
  ok(
    "RH cobrado só do período na janela e não dispensado",
    cobranca.length === 1 && /2º de 3/.test(cobranca[0].titulo)
  );
  const antes = eventos.length;
  await aud.avisarRodadasFeriasPendentes();
  ok("no mesmo dia não repete", eventos.length === antes);

  console.log(falhas ? `falhas=${falhas}` : "falhas=0");
  process.exit(falhas ? 1 : 0);
})();
