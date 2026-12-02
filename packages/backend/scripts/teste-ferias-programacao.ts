/** Programação de férias no formato da planilha. npx ts-node -P tsconfig.json --transpile-only scripts/teste-ferias-programacao.ts */
import { FeriasControleService } from "../src/modules/ferias-controle/ferias-controle.service";
import { montarProgramacaoFerias as montar } from "../src/utils/ferias-programacao";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
const HOJE = "2026-01-01";
const montarProgramacaoFerias = (s: Parameters<typeof montar>[0], hoje = HOJE) => montar(s, hoje);
const per = (ini: string, fim: string) => ({
  dataInicio: `${ini}T03:00:00.000Z`,
  dataFim: `${fim}T12:00:00.000Z`
});
const sol = (id: string, status: string, metadados: object) => ({
  id,
  funcionarioId: "f1",
  status,
  metadados
});

/* Linha 1 da planilha: 05 a 09/01 + 12 a 26/01, 20 dias, abono. */
const [a] = montarProgramacaoFerias([
  sol("s1", "APROVADA", {
    periodos: [per("2026-01-12", "2026-01-26"), per("2026-01-05", "2026-01-09")],
    diasVendidos: 10,
    adiantamento13: true
  })
]);
ok("1º período é o mais cedo", a.primeiro?.inicio === "2026-01-05" && a.mes === "2026-01");
ok("20 dias, 15 restantes", a.numeroDias === 20 && a.diasRestantes === 15);
ok("abono e 13º", a.abono && a.adiantamento13 === true);
ok("pagamento 2 dias antes", a.prazoPagamento === "2026-01-03");
ok(
  "registro antigo com dois períodos possíveis: a definir",
  a.adiantamento13Periodos.every((p) => p.situacao === "A_DEFINIR")
);
const [c13] = montarProgramacaoFerias([
  sol("s13", "APROVADA", {
    periodos: [per("2027-03-29", "2027-04-02"), per("2027-09-08", "2027-09-21")],
    adiantamento13: true,
    adiantamento13Periodo: { inicio: "2027-03-29", fim: "2027-04-02" }
  })
]);
ok(
  "13º no 1º período",
  c13.adiantamento13Periodos[0].situacao === "SIM" &&
    c13.adiantamento13Periodos[1].situacao === "NAO" &&
    c13.adiantamento13 === true
);
const [d13] = montarProgramacaoFerias([
  sol("s14", "APROVADA", {
    periodos: [per("2027-03-29", "2027-04-02"), per("2027-04-12", "2027-04-20")],
    adiantamento13: true,
    adiantamento13Periodo: { inicio: "2027-04-12", fim: "2027-04-20" }
  })
]);
ok(
  "13º no 2º período",
  d13.adiantamento13Periodos[1].situacao === "SIM" &&
    d13.adiantamento13Periodos[0].situacao === "NAO"
);
const [b] = montarProgramacaoFerias([
  sol("s2", "APROVADA", {
    periodos: [per("2026-03-02", "2026-03-16")],
    periodosPendentes: [{ id: "x", dias: 5 }]
  })
]);
ok("cancelado a reagendar conta nos restantes", b.diasRestantes === 5 && b.numeroDias === 20);
const c = montarProgramacaoFerias([
  sol("s3", "APROVADA", { periodos: [per("2026-04-06", "2026-04-16")] }),
  sol("s4", "PENDENTE", { periodos: [per("2026-05-04", "2026-05-14")], alteracaoDeId: "s3" })
]);
ok("mudança em análise não duplica a linha", c.length === 1 && c[0].solicitacaoId === "s3");
ok("sem períodos: fora", montarProgramacaoFerias([sol("s5", "APROVADA", {})]).length === 0);
/* Colunas dinâmicas: só o que ainda vai acontecer. */
const ferias = sol("sd", "APROVADA", {
  periodos: [
    per("2026-04-06", "2026-04-16"),
    per("2026-06-01", "2026-06-05"),
    per("2026-09-01", "2026-09-14")
  ],
  adiantamento13: true,
  adiantamento13Periodo: { inicio: "2026-04-06", fim: "2026-04-16" },
  planejamento: { prazoPagamento: "2026-04-01" }
});
const [antes] = montarProgramacaoFerias([ferias], "2026-03-01");
ok(
  "antes: período é o 1º, com o prazo definido",
  antes.primeiro?.inicio === "2026-04-06" &&
    antes.demais.length === 2 &&
    antes.prazoPagamento === "2026-04-01"
);
const [durante] = montarProgramacaoFerias([ferias], "2026-04-16");
ok(
  "último dia do 1º: ainda em andamento",
  durante.primeiro?.inicio === "2026-04-06" && durante.emAndamento
);
const [depois] = montarProgramacaoFerias([ferias], "2026-04-17");
ok(
  "encerrado o 1º: o período passa a ser o 2º",
  depois.primeiro?.inicio === "2026-06-01" && depois.demais.length === 1 && !depois.emAndamento
);
ok("dias do que falta: 5 + 14", depois.numeroDias === 19 && depois.diasRestantes === 14);
ok(
  "prazo do 1º não vale para o 2º",
  depois.prazoPagamento === "2026-05-30" && !depois.prazoAjustado
);
ok(
  "13º só dos que faltam, com o número no ciclo",
  depois.adiantamento13Periodos.map((p) => `${p.ordem}${p.situacao}`).join() === "2NAO,3NAO"
);
ok(
  "tudo usufruído: sai da programação",
  montarProgramacaoFerias([ferias], "2026-09-15").length === 0
);
const [soPend] = montarProgramacaoFerias(
  [
    sol("sp", "APROVADA", {
      periodos: [per("2026-01-05", "2026-01-09")],
      periodosPendentes: [{ id: "x", dias: 5 }]
    })
  ],
  "2026-03-01"
);
ok(
  "só dias a reagendar: continua na lista, sem período",
  soPend.primeiro === null && soPend.diasAReagendar === 5 && soPend.prazoPagamento === null
);
/* Campo de planejamento: prazo de pagamento. */
let gravado: { metadados: Record<string, unknown> } | null = null;
let dono = "outro";
const prisma = {
  solicitacao: {
    findUnique: async () => ({
      tipo: "FERIAS",
      status: "APROVADA",
      metadados: { periodos: [per("2099-02-09", "2099-02-13")], cicloNumero: 1 },
      funcionario: { userId: dono }
    }),
    update: async ({ data }: { data: { metadados: Record<string, unknown> } }) => (gravado = data)
  },
  user: { findFirst: async () => ({ id: "rh", name: "Rita" }) }
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const svc = new FeriasControleService(prisma as any);
const erro = async (p: Promise<unknown>) => p.then(() => "").catch((e: Error) => e.message);
(async () => {
  await svc.definirPrazoPagamento("s1", "2026-02-01", "sub");
  const m = gravado!.metadados;
  ok("grava só o planejamento, mantendo o resto", m.cicloNumero === 1 && !!m.periodos);
  const [l] = montarProgramacaoFerias([sol("s1", "APROVADA", m)]);
  ok("prazo definido prevalece", l.prazoPagamento === "2026-02-01" && l.prazoAjustado);
  await svc.definirPrazoPagamento("s1", null, "sub");
  const [v] = montarProgramacaoFerias([sol("s1", "APROVADA", gravado!.metadados)]);
  ok("limpar volta ao calculado", v.prazoPagamento === "2099-02-07" && !v.prazoAjustado);
  ok(
    "data inválida recusada",
    /data válida/.test(await erro(svc.definirPrazoPagamento("s1", "2026-13-01", "sub")))
  );
  dono = "rh";
  ok(
    "não altera as próprias férias",
    /próprias/.test(await erro(svc.definirPrazoPagamento("s1", "2026-02-01", "sub")))
  );
  console.log(falhas ? `falhas=${falhas}` : "falhas=0");
  process.exit(falhas ? 1 : 0);
})();
