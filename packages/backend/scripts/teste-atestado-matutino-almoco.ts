/**
 * Atestado matutino + retorno dentro do horário de almoço: o almoço canônico não conta como
 * trabalhado (caso real: atestado 08:00–12:00, entrada 12:00, saída 16:00 dava +1h indevido).
 * npx ts-node -P tsconfig.json --transpile-only scripts/teste-atestado-matutino-almoco.ts
 */
import {
  aplicarMargemCalculoDiario,
  calcularJanelasEfetivasComCreditoDeslocamento,
  calcularJornadaComAtestadosParciais,
  descontarAlmocoCanonicoComoPausa,
  prepararRegsCalculoAtestadosParciais,
  resolverJornadaHistoricoContexto
} from "../src/utils/jornada-historico";
import { calcHorasTrabalhadasMinutos } from "../src/utils/calc-horas-trabalhadas";
import { montarRelatorioQuadro } from "../src/utils/historico-quadro";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const JORNADA = {
  horaEntrada: "08:00",
  horaSaida: "16:00",
  almocoMinMin: 60,
  almocoPodeIniciarA: "12:00",
  almocoPodeIniciarAte: "15:00"
};

/** Saldo do dia com a mesma sequência do banco de horas (atestado parcial). */
function saldoDoDia(regs: Array<{ tipo: string; minuto: number }>, atestado: [string, string]) {
  const janelas = [{ horarioInicio: atestado[0], horarioFim: atestado[1] }];
  const esperada = calcularJornadaComAtestadosParciais(janelas, {
    ...JORNADA,
    jornadaDiariaMin: 420
  });
  const prep = prepararRegsCalculoAtestadosParciais({
    registros: regs,
    janelas,
    ...JORNADA,
    fecharVespertinoNoMarco: true
  });
  const horas = calcHorasTrabalhadasMinutos(prep.registros, {
    exigirIntervalo: !prep.semAlmoco,
    ...JORNADA,
    toleranciaEntradaMin: 5,
    toleranciaSaidaMin: 5
  } as never);
  return {
    esperada,
    horas,
    saldo: aplicarMargemCalculoDiario(horas - esperada, 0),
    naoComputado: prep.almocoNaoComputadoMin
  };
}

/* Caso real (Edna, 12/11/2026): entrada 12:00, "início de intervalo" 15:58 (tratado como saída). */
const caso = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("12:00") },
    { tipo: "INICIO_INTERVALO", minuto: min("15:58") }
  ],
  ["08:00", "12:00"]
);
ok(
  "caso real: esperada 3h, horas 3h, saldo 0 (antes dava +1h)",
  caso.esperada === 180 && caso.horas === 180 && caso.saldo === 0
);
ok("caso real: 60 min de almoço não computados", caso.naoComputado === 60);

/* Entrada às 13:00 (depois do almoço): nada muda. */
const tarde = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("13:00") },
    { tipo: "SAIDA", minuto: min("16:00") }
  ],
  ["08:00", "12:00"]
);
ok("entrada 13:00 até 16:00: saldo 0, sem desconto", tarde.saldo === 0 && tarde.naoComputado === 0);

/* Entrada às 12:30: só os 30 min restantes do almoço deixam de contar. */
const meio = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("12:30") },
    { tipo: "SAIDA", minuto: min("16:00") }
  ],
  ["08:00", "12:00"]
);
ok("entrada 12:30: desconta 30 min e fica em 0", meio.naoComputado === 30 && meio.saldo === 0);

/* Hora extra real depois do expediente continua valendo. */
const he = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("12:00") },
    { tipo: "SAIDA", minuto: min("17:00") }
  ],
  ["08:00", "12:00"]
);
ok("saiu 17:00: 4h trabalhadas (13–17) contra 3h esperadas = +1h real", he.saldo === 60);

/* Saiu antes do fim do almoço: não fica negativo por causa do ajuste. */
const curto = descontarAlmocoCanonicoComoPausa(
  [
    { tipo: "ENTRADA", minuto: min("12:00") },
    { tipo: "SAIDA", minuto: min("12:40") }
  ],
  JORNADA
);
ok(
  "saída 12:40 dentro do almoço: só desconta até a saída (sem horas negativas)",
  curto.minutos === 40
);

/* Sem saída (dia em andamento): não mexe. */
const aberto = descontarAlmocoCanonicoComoPausa(
  [{ tipo: "ENTRADA", minuto: min("12:00") }],
  JORNADA
);
ok("sem saída (em andamento): não altera", aberto.minutos === 0);

/* Almoço registrado: não mexe. */
const comAlmoco = descontarAlmocoCanonicoComoPausa(
  [
    { tipo: "ENTRADA", minuto: min("12:00") },
    { tipo: "INICIO_INTERVALO", minuto: min("14:00") },
    { tipo: "FIM_INTERVALO", minuto: min("15:00") },
    { tipo: "SAIDA", minuto: min("16:00") }
  ],
  JORNADA
);
ok("com almoço registrado: não altera", comAlmoco.minutos === 0);

/* Voltou de manhã (atestado 08:00–10:00) e ficou direto até 16:00 sem almoço: o almoço não conta. */
const manha = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("10:00") },
    { tipo: "SAIDA", minuto: min("16:00") }
  ],
  ["08:00", "10:00"]
);
ok(
  "volta 10:00, sem almoço, até 16:00: 5h esperadas, 5h computadas, saldo 0",
  manha.esperada === 300 && manha.horas === 300 && manha.saldo === 0 && manha.naoComputado === 60
);

/* Atestado à tarde (14:00–16:00), saiu 14:00 sem ter batido almoço: o almoço também não conta. */
const tardeAt = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("08:00") },
    { tipo: "SAIDA", minuto: min("14:00") }
  ],
  ["14:00", "16:00"]
);
ok(
  "atestado vespertino, 08:00–14:00 sem almoço: 5h esperadas, 5h computadas, saldo 0",
  tardeAt.esperada === 300 && tardeAt.horas === 300 && tardeAt.saldo === 0
);

/* Saiu antes do almoço para o atestado: nada a descontar. */
const antes = saldoDoDia(
  [
    { tipo: "ENTRADA", minuto: min("08:00") },
    { tipo: "SAIDA", minuto: min("12:00") }
  ],
  ["12:00", "16:00"]
);
ok(
  "saiu 12:00 para atestado à tarde: saldo 0, sem desconto",
  antes.saldo === 0 && antes.naoComputado === 0
);

/* Varredura: todas as combinações de atestado parcial e batidas (passo de 30 min). O almoço
   canônico (12:00–13:00) nunca pode contar como hora trabalhada quando não há almoço registrado. */
const ov = (a0: number, a1: number, b0: number, b1: number) =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
const hh = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
let combinacoes = 0;
const divergencias: string[] = [];
for (let hi = 480; hi < 960; hi += 30)
  for (let hf = hi + 30; hf <= 960; hf += 30)
    for (let e = 480; e < 960; e += 30)
      for (let sa = e + 30; sa <= 960; sa += 30)
        for (const tipoSaida of ["SAIDA", "INICIO_INTERVALO"]) {
          /* batida dentro da janela do atestado é descartada pelo sistema (outra regra). */
          if ((e >= hi && e < hf) || (sa > hi && sa < hf)) continue;
          const janelas = [{ horarioInicio: hh(hi), horarioFim: hh(hf) }];
          const prep = prepararRegsCalculoAtestadosParciais({
            registros: [
              { tipo: "ENTRADA", minuto: e },
              { tipo: tipoSaida, minuto: sa }
            ],
            janelas,
            ...JORNADA,
            fecharVespertinoNoMarco: true
          });
          /* INÍCIO de intervalo "de verdade" (não tratado como saída) segue a regra própria de almoço. */
          if (tipoSaida === "INICIO_INTERVALO" && !prep.semAlmoco) continue;
          const horas = calcHorasTrabalhadasMinutos(prep.registros, {
            exigirIntervalo: !prep.semAlmoco,
            ...JORNADA,
            toleranciaEntradaMin: 5,
            toleranciaSaidaMin: 5
          } as never);
          const esperado = ov(e, sa, 480, 960) - ov(e, sa, 720, 780);
          combinacoes++;
          if (horas !== esperado)
            divergencias.push(
              `atestado ${hh(hi)}-${hh(hf)} ${hh(e)}→${hh(sa)} ${tipoSaida}: ${horas} ≠ ${esperado}`
            );
        }
ok(
  `varredura de ${combinacoes} combinações: almoço nunca conta como trabalhado (divergências: ${divergencias.length})`,
  divergencias.length === 0
);
divergencias.slice(0, 5).forEach((d) => console.log("  ", d));
void calcularJanelasEfetivasComCreditoDeslocamento;

/* Espelho/PDF (quadro mensal) igual ao banco, com a explicação do ajuste. */
const jornadaCtx = resolverJornadaHistoricoContexto({
  jornadaHorasDia: 8,
  jornadaPeriodo: {
    nome: "Efetivo 08h-16h",
    jornadaDiariaMin: 420,
    horaEntrada: "08:00",
    horaSaida: "16:00",
    almocoMinMin: 60,
    almocoPodeIniciarA: "12:00",
    almocoPodeIniciarAte: "15:00",
    toleranciaEntradaMin: 5
  }
} as never);
const q = montarRelatorioQuadro(
  [
    { tipo: "ENTRADA", dataHora: new Date("2026-11-12T12:00:39-03:00") },
    { tipo: "INICIO_INTERVALO", dataHora: new Date("2026-11-12T15:58:09-03:00") }
  ],
  [
    {
      tipo: "ATESTADO",
      dataInicio: new Date("2026-11-12T00:00:00-03:00"),
      dataFim: new Date("2026-11-12T23:59:59-03:00"),
      horarioInicio: "08:00",
      horarioFim: "12:00"
    }
  ] as never,
  11,
  2026,
  { ...jornadaCtx, atestadoTempoRetornoMin: 60, atestadoTempoIdaMin: 60 } as never,
  [],
  100,
  200,
  200
);
const d = q.dias.find((x) => x.iso === "2026-11-12")!;
ok("espelho: horas 3h00 e saldo 0h00", d.horasMin === 180 && d.saldoMin === 0);
ok(
  "espelho: explica o almoço não computado",
  (d.ajustesAlmoco ?? []).some((t) => t.includes("Almoço não computado: 60 min"))
);

console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
process.exit(falhas ? 1 : 0);
