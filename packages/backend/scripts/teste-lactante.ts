/**
 * Lactante (CLT art. 396): regra pura, vigência, validação do cadastro e espelho (quadro mensal).
 * npx ts-node -P tsconfig.json --transpile-only scripts/teste-lactante.ts
 */
import {
  aplicarLactante,
  fimDoBeneficioLactante,
  lactanteTocaPeriodo,
  validarLactante,
  vigenciaLactanteDe
} from "../src/utils/lactante";
import { montarRelatorioQuadro } from "../src/utils/historico-quadro";
import { resolverJornadaHistoricoContexto } from "../src/utils/jornada-historico";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};

/* ── Vigência ── */
ok(
  "6 meses a partir de 01/11: termina em 30/04 (inclusive)",
  fimDoBeneficioLactante({ inicio: "2026-11-01", duracao: 6, unidade: "MESES" }) === "2027-04-30"
);
ok(
  "meses civis: 31/08 + 6 meses termina em 28/02",
  fimDoBeneficioLactante({ inicio: "2026-08-31", duracao: 6, unidade: "MESES" }) === "2027-02-27" ||
    fimDoBeneficioLactante({ inicio: "2026-08-31", duracao: 6, unidade: "MESES" }) === "2027-02-28"
);
ok(
  "duração em dias: 30 dias de 01/11 terminam em 30/11",
  fimDoBeneficioLactante({ inicio: "2026-11-01", duracao: 30, unidade: "DIAS" }) === "2026-11-30"
);
ok(
  "prorrogação posterior estende o fim",
  fimDoBeneficioLactante({
    inicio: "2026-11-01",
    duracao: 6,
    unidade: "MESES",
    prorrogadoAte: "2027-08-31"
  }) === "2027-08-31"
);
const vig = vigenciaLactanteDe(
  {
    lactante: true,
    lactanteInicio: "2026-09-01",
    lactanteDuracao: 2,
    lactanteDuracaoUnidade: "MESES"
  },
  60
)!;
ok(
  "vigência montada dos campos do funcionário",
  vig.inicio === "2026-09-01" && vig.fim === "2026-10-31"
);
ok(
  "sem a marcação não há vigência",
  vigenciaLactanteDe({ lactante: false, lactanteInicio: "2026-09-01", lactanteDuracao: 2 }, 60) ===
    null
);
ok(
  "toca o mês de outubro, não toca dezembro",
  lactanteTocaPeriodo(vig, "2026-10-01", "2026-10-31") &&
    !lactanteTocaPeriodo(vig, "2026-12-01", "2026-12-31")
);

/* ── Regra do dia ── */
const v = { inicio: "2026-09-01", fim: "2026-12-31", minutosDia: 60 };
const dia = "2026-09-10";
const r = (saldoSemMin: number, jornadaMin = 480, d = dia) =>
  aplicarLactante({ dia: d, saldoSemMin, jornadaMin, vigencia: v });
ok("jornada cheia sem pausa: saldo 0, sem hora extra", r(0).saldoMin === 0);
ok(
  "almoço de 2h (déficit −60): perdoado, saldo 0",
  r(-60).saldoMin === 0 && r(-60).perdoadoMin === 60
);
ok("déficit de 90: perdoa 60, sobra −30", r(-90).saldoMin === -30);
ok("déficit de 20: perdoa 20", r(-20).saldoMin === 0 && r(-20).perdoadoMin === 20);
ok("hora extra real (+60) é mantida, sem somar o benefício", r(60).saldoMin === 60);
ok("dia sem batidas: falta cai de −480 para −420", r(-480).saldoMin === -420);
ok("jornada esperada exibida cai 60", r(0).jornadaEsperadaMin === 420);
ok(
  "fora da vigência: sem efeito",
  r(-60, 480, "2027-01-05").saldoMin === -60 && !r(-60, 480, "2027-01-05").ativo
);
ok("antes do início: sem efeito", !r(-60, 480, "2026-08-31").ativo);
ok("dia sem jornada (fim de semana/feriado): sem efeito", !r(-30, 0).ativo);
ok(
  "jornada menor que o benefício: abatimento limitado à jornada",
  aplicarLactante({ dia, saldoSemMin: -30, jornadaMin: 30, vigencia: v }).jornadaEsperadaMin === 0
);

/* ── Validação do cadastro ── */
const base = {
  lactante: true,
  genero: "Feminino",
  nascimentoFilho: "2026-08-20",
  inicio: "2026-09-01",
  duracao: 6,
  unidade: "MESES",
  hoje: "2026-11-18"
};
const erro = (e: object) => "erro" in validarLactante({ ...base, ...e });
ok("cadastro válido", !erro({}));
ok("masculino é recusado", erro({ genero: "Masculino" }));
ok("sem gênero é recusado", erro({ genero: null }));
ok("sem nascimento é recusado", erro({ nascimentoFilho: null }));
ok("nascimento futuro é recusado", erro({ nascimentoFilho: "2027-01-01" }));
ok("sem início é recusado", erro({ inicio: null }));
ok("sem duração é recusado", erro({ duracao: null }) && erro({ duracao: 0 }));
ok("unidade inválida é recusada", erro({ unidade: "ANOS" }));
ok("Alta Administração é recusada", erro({ categoria: "ALTA_ADMINISTRACAO" }));
ok("prorrogação anterior ao fim é recusada", erro({ prorrogadoAte: "2026-12-01" }));
ok("prorrogação posterior é aceita", !erro({ prorrogadoAte: "2027-06-30" }));
const desmarcado = validarLactante({ ...base, lactante: false });
ok(
  "desmarcar limpa tudo",
  !("erro" in desmarcado) && desmarcado.inicio === null && desmarcado.duracao === null
);

/* ── Espelho (quadro mensal): mesmo cálculo do banco ── */
const MES = 9;
const ANO = 2026;
const d2 = (d: number) => `2026-09-${String(d).padStart(2, "0")}`;
const reg = (d: number, hhmm: string, tipo: string) => ({
  tipo,
  dataHora: new Date(`${d2(d)}T${hhmm}:00-03:00`)
});
const regsDia = (d: number, ini: string, fim: string, saida = "17:00") => [
  reg(d, "08:00", "ENTRADA"),
  reg(d, ini, "INICIO_INTERVALO"),
  reg(d, fim, "FIM_INTERVALO"),
  reg(d, saida, "SAIDA")
];
const registros = [
  ...regsDia(1, "12:00", "13:00") /* terça: 08–17, 1h de almoço = 8h */,
  ...regsDia(2, "12:00", "14:00") /* quarta: almoço de 2h = 7h */,
  ...regsDia(3, "12:00", "13:00", "16:00") /* quinta: saída 1h antes = 7h */
];
const jornadaBase = {
  jornadaHorasDia: 8,
  jornadaPeriodo: {
    nome: "Padrão",
    jornadaDiariaMin: 480,
    horaEntrada: "08:00",
    horaSaida: "17:00"
  },
  configuracaoHoraEntrada: "08:00",
  configuracaoHoraSaida: "17:00"
};
const semBeneficio = resolverJornadaHistoricoContexto(jornadaBase as never);
const comBeneficio = resolverJornadaHistoricoContexto({
  ...jornadaBase,
  lactante: true,
  lactanteInicio: new Date("2026-09-01T12:00:00-03:00"),
  lactanteDuracao: 6,
  lactanteDuracaoUnidade: "MESES",
  configuracaoLactanteMinutosDia: 60
} as never);
const quadro = (j: typeof semBeneficio) =>
  montarRelatorioQuadro(registros, [], MES, ANO, j, [], 100, 200, 200);
const q0 = quadro(semBeneficio);
const q1 = quadro(comBeneficio);
const p = (q: typeof q0, d: number) => q.dias.find((x) => x.iso === d2(d))!;
ok("sem benefício: almoço de 2h gera −60 (base)", p(q0, 2).saldoMin === -60);
ok("com benefício: almoço de 2h = 0", p(q1, 2).saldoMin === 0);
ok("com benefício: saída 1h antes = 0", p(q1, 3).saldoMin === 0);
ok("com benefício: jornada cheia sem pausa = 0 (não vira +60)", p(q1, 1).saldoMin === 0);
ok(
  "dia tem a marca do benefício para o espelho",
  !!p(q1, 2).lactante && p(q1, 2).lactante!.perdoadoMin === 60
);
ok("sem benefício não há marca", !p(q0, 2).lactante);
const falta = p(q1, 4); /* sexta sem batidas */
ok(
  "dia sem batidas: falta reduzida (−420 em vez de −480)",
  p(q0, 4).saldoMin === -480 && falta.saldoMin === -420
);
ok("fim de semana sem efeito", !p(q1, 5).lactante && !p(q1, 6).lactante);

console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
process.exit(falhas ? 1 : 0);
