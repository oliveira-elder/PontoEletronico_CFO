/* Virada de ciclo no meio do mês: a conta da folha precisa fechar. Sem banco. */
import { zeragensNoIntervalo } from "../src/utils/banco-horas-zeragem";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
/* Caso real: 0h59 + 3h00, ciclo virou em 19/08 com 3h24, total 0h35. */
const z = zeragensNoIntervalo(
  [
    { inicio: "2026-07-06", saldoFinalMinutos: 204 },
    { inicio: "2026-08-19", saldoFinalMinutos: 35 }
  ],
  "2026-08-01",
  "2026-08-31"
);
confere("aponta a virada com o saldo zerado", z.length === 1 && z[0].data === "2026-08-19");
confere("a conta fecha", 59 + 180 - z.reduce((s, x) => s + x.saldoZeradoMinutos, 0) === 35);
confere(
  "mês sem virada: nada",
  zeragensNoIntervalo([{ inicio: "2026-08-19", saldoFinalMinutos: 35 }], "2026-09-01", "2026-09-30")
    .length === 0
);
confere(
  "saldo negativo também é zerado",
  zeragensNoIntervalo(
    [
      { inicio: "2026-07-01", saldoFinalMinutos: -90 },
      { inicio: "2026-12-31", saldoFinalMinutos: 0 }
    ],
    "2026-12-01",
    "2026-12-31"
  )[0].saldoZeradoMinutos === -90
);
console.log(`falhas=${falhas}`);
process.exit(falhas ? 1 : 0);
