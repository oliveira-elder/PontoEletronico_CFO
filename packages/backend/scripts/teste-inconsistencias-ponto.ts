/** Inconsistências da lista de funcionários. npx ts-node -P tsconfig.json --transpile-only scripts/teste-inconsistencias-ponto.ts */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";
import { inconsistenciasDoDia } from "../src/utils/inconsistencias-ponto";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
const normal = { obrigado: true, esperado: true, parcial: false };
const m = (t: string[], s = normal) => inconsistenciasDoDia(t, s).join();

ok("dia útil sem registro", m([]) === "SEM_REGISTRO");
ok("ciclo completo", m(["ENTRADA", "INICIO_INTERVALO", "FIM_INTERVALO", "SAIDA"]) === "");
ok("entrada e saída sem intervalo", m(["ENTRADA", "SAIDA"]) === "");
ok("sem saída", m(["ENTRADA"]) === "SEM_SAIDA");
ok("sem entrada", m(["SAIDA"]) === "SEM_ENTRADA");
ok("intervalo sem retorno", m(["ENTRADA", "INICIO_INTERVALO", "SAIDA"]) === "INTERVALO_ABERTO");
ok("pausa sem retorno", m(["ENTRADA", "INTERROMPER_EXPEDIENTE", "SAIDA"]) === "PAUSA_ABERTA");
ok("fim de semana sem registro não aponta", m([], { ...normal, esperado: false }) === "");
ok("sem obrigação de ponto não aponta", m(["ENTRADA"], { ...normal, obrigado: false }) === "");
ok("atestado parcial tolera ciclo incompleto", m(["ENTRADA"], { ...normal, parcial: true }) === "");

/* Consulta em lote: nov/2026, semana de 02 (feriado) a 08. */
const dia = (d: string) => new Date(`${d}T12:00:00-03:00`);
const svc = Object.create(AuditoriaService.prototype) as any;
svc.prisma = {
  configuracaoSistema: {
    findUnique: async () => ({ diasUteis: "[false,true,true,true,true,true,false]" })
  },
  feriadoConfig: {
    findMany: async () => [{ data: new Date("2026-11-02T00:00:00Z"), marcoHorario: null }]
  },
  afastamento: {
    findMany: async () => [
      {
        funcionarioId: "f1",
        dataInicio: dia("2026-11-05"),
        dataFim: dia("2026-11-05"),
        horarioInicio: null,
        horarioFim: null
      }
    ]
  },
  funcionarioCategoriaHistorico: { findMany: async () => [] },
  funcionarioCessaoHistorico: { findMany: async () => [] },
  user: {
    findMany: async () => [
      { id: "u1", primeiroLoginEm: dia("2026-01-01") },
      { id: "u2", primeiroLoginEm: dia("2026-01-01") }
    ]
  }
};
const base = {
  categoria: "CONCURSADO",
  isManager: false,
  isFiscal: false,
  registroPontoObrigatorio: null,
  pontoObrigatorioDesde: null,
  dataAdmissao: null,
  dataDesligamento: null
};
(async () => {
  const registros = new Map([
    [
      "f1",
      new Map([
        ["2026-11-03", [{ tipo: "ENTRADA" }, { tipo: "SAIDA" }]],
        ["2026-11-04", [{ tipo: "ENTRADA" }]]
      ])
    ]
  ]);
  const r = await svc.inconsistenciasDosFuncionarios(
    [
      { ...base, id: "f1", userId: "u1" },
      { ...base, id: "chefe", userId: "u2", isManager: true }
    ],
    registros,
    "2026-11-02",
    "2026-11-08"
  );
  const f1 = r.get("f1");
  ok(
    "feriado, afastamento e fim de semana fora; sem saída e falta apontados",
    f1.map((d: any) => `${d.dia}:${d.motivos}`).join(" ") ===
      "2026-11-04:SEM_SAIDA 2026-11-06:SEM_REGISTRO"
  );
  ok("chefe sem obrigação de ponto não aponta", r.get("chefe").length === 0);
  console.log(falhas ? `falhas=${falhas}` : "falhas=0");
  process.exit(falhas ? 1 : 0);
})();
