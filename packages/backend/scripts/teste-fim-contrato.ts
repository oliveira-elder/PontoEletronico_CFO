import { proximoFimContrato } from "../src/utils/fim-contrato";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
const hoje = "2026-11-18";

/* Caso da tela: curso até 30/11/2026, lotação até 08/12/2026 → vale o curso. */
const a = proximoFimContrato({ contratoTermino: "2026-11-30", lotacaoTermino: "2026-12-08" }, hoje);
ok(
  "curso (30/11) antes da lotação (08/12): usa o curso",
  a?.data === "2026-11-30" && a.origem === "CONTRATO"
);
const b = proximoFimContrato({ contratoTermino: "2027-02-28", lotacaoTermino: "2026-12-08" }, hoje);
ok("lotação antes do contrato: usa a lotação", b?.data === "2026-12-08" && b.origem === "LOTACAO");
const c = proximoFimContrato(
  { contratoTermino: "2027-02-28", lotacaoTermino: "2026-12-08", dataDesligamento: "2026-11-25" },
  hoje
);
ok(
  "desligamento agendado primeiro: usa o desligamento",
  c?.data === "2026-11-25" && c.origem === "DESLIGAMENTO"
);
const d = proximoFimContrato({ contratoTermino: "2026-10-01", lotacaoTermino: "2026-12-08" }, hoje);
ok("data já passada é ignorada", d?.data === "2026-12-08");
ok("hoje conta como futuro", proximoFimContrato({ contratoTermino: hoje }, hoje)?.data === hoje);
ok("sem datas: null", proximoFimContrato({}, hoje) === null);
ok("só datas passadas: null", proximoFimContrato({ contratoTermino: "2026-01-01" }, hoje) === null);
ok(
  "empate: contrato primeiro",
  proximoFimContrato({ contratoTermino: "2026-12-01", lotacaoTermino: "2026-12-01" }, hoje)
    ?.origem === "CONTRATO"
);

console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
process.exit(falhas ? 1 : 0);
