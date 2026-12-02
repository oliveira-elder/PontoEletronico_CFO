import {
  inicioEmQuinta,
  motivoVedacaoInicio,
  validarPeriodosFerias
} from "../src/utils/ferias-regras";

let falhas = 0;
function ok(c: boolean, m: string) {
  console.log(`${c ? "OK  " : "FALHA"} ${m}`);
  if (!c) falhas++;
}
const cal = { diasUteis: [false, true, true, true, true, true, false], feriados: [] as string[] };
const regras = {
  antecedenciaMinDias: 0,
  minimoGrandePeriodo: 14,
  minimoOutrosPeriodos: 5,
  maxPeriodos: 3,
  maxDiasVenda: 10,
  vedacaoPreFeriadoDias: 0
};
const val = (inicio: string, fim: string, extra = {}) =>
  validarPeriodosFerias({
    periodos: [{ inicio, fim }],
    diasVenda: 0,
    regras,
    hoje: "2026-11-01",
    calendario: cal,
    ...extra
  });

// 2026-11-19 é quinta-feira; 18 quarta; 20 sexta; 23 segunda.
ok(inicioEmQuinta("2026-11-19"), "19/11/2026 é quinta");
ok(
  !inicioEmQuinta("2026-11-18") && !inicioEmQuinta("2026-11-20") && !inicioEmQuinta("2026-11-23"),
  "demais dias não"
);
ok(!!motivoVedacaoInicio("2026-11-19", 0, cal), "vale mesmo com vedação pré-feriado em 0 dias");
ok(
  val("2026-11-19", "2026-12-03").some((e) => e.includes("quintas-feiras")),
  "início na quinta: erro"
);
ok(val("2026-11-23", "2026-12-07").length === 0, "início na segunda: ok");
ok(val("2026-11-18", "2026-12-02").length === 0, "início na quarta: ok");
ok(
  val("2026-11-19", "2026-12-03", { ignorarVedacao: true }).length === 0,
  "RH com ignorarVedacao pode agendar"
);
ok(
  validarPeriodosFerias({
    periodos: [
      { inicio: "2026-11-23", fim: "2026-12-07" },
      { inicio: "2026-12-17", fim: "2026-12-21" }
    ],
    diasVenda: 0,
    regras,
    hoje: "2026-11-01",
    calendario: cal
  }).some((e) => e.includes("Período 2") && e.includes("quinta")),
  "segundo período na quinta (17/12) também barrado"
);
console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
process.exit(falhas ? 1 : 0);
