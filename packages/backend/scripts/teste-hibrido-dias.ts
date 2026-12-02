import {
  diaDaSemanaCivil,
  hibridoEmCasaNoDia,
  modalidadeEfetivaNoDia,
  modalidadeNoDia,
  normalizarDiasHibrido,
  registrarMudancaModalidade,
  type VigenciaModalidade
} from "../src/utils/modalidade-historico";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};

/* 2026-11-23 = segunda, 24 = terça, 25 = quarta, 26 = quinta. */
ok(
  "dia da semana civil",
  diaDaSemanaCivil("2026-11-23") === 1 && diaDaSemanaCivil("2026-11-29") === 0
);
ok("normaliza dias", JSON.stringify(normalizarDiasHibrido([3, 1, 1, 9, "2", -1])) === "[1,2,3]");

const v: VigenciaModalidade[] = [
  { desde: "2000-01-01", modalidade: "PRESENCIAL", hibridoDias: [] },
  { desde: "2026-11-10", modalidade: "HIBRIDO", hibridoDias: [1, 3] },
  { desde: "2026-11-24", modalidade: "HIBRIDO", hibridoDias: [2] }
];
ok("antes do híbrido: presencial", modalidadeEfetivaNoDia(v, "2026-11-09") === "PRESENCIAL");
ok(
  "seg 16/11 (dia marcado) → regras do home office",
  modalidadeEfetivaNoDia(v, "2026-11-16") === "HOME_OFFICE"
);
ok(
  "ter 17/11 (não marcado) → híbrido presencial",
  modalidadeEfetivaNoDia(v, "2026-11-17") === "HIBRIDO"
);
ok(
  "dia passado não muda quando troca os dias: qua 18/11 segue em casa",
  hibridoEmCasaNoDia(v, "2026-11-18")
);
ok("depois da troca: seg 30/11 não é mais casa", !hibridoEmCasaNoDia(v, "2026-11-30"));
ok("depois da troca: ter 24/11 é casa", hibridoEmCasaNoDia(v, "2026-11-24"));
ok("rótulo segue híbrido (modalidade crua)", modalidadeNoDia(v, "2026-11-16") === "HIBRIDO");
const legado: VigenciaModalidade[] = [
  { desde: "2000-01-01", modalidade: "HIBRIDO", hibridoDias: [] }
];
ok(
  "legado sem dias: qualquer dia pode ser casa (regra antiga)",
  hibridoEmCasaNoDia(legado, "2026-11-20")
);
ok(
  "legado sem dias: efetiva continua híbrido",
  modalidadeEfetivaNoDia(legado, "2026-11-20") === "HIBRIDO"
);
ok(
  "home office puro",
  modalidadeEfetivaNoDia(
    [{ desde: "2000-01-01", modalidade: "HOME_OFFICE", hibridoDias: [] }],
    "2026-11-20"
  ) === "HOME_OFFICE"
);

/* registrarMudancaModalidade com banco simulado. */
type Row = {
  funcionarioId: string;
  desde: Date;
  homeOffice: boolean;
  hibrido: boolean;
  hibridoDias: number[];
};
const rows: Row[] = [];
const db = {
  funcionarioModalidadeHistorico: {
    findMany: async () => rows.slice(),
    createMany: async ({ data }: { data: Row[] }) => void rows.push(...data),
    upsert: async ({
      where,
      create,
      update
    }: {
      where: { funcionarioId_desde: { desde: Date } };
      create: Row;
      update: Partial<Row>;
    }) => {
      const i = rows.findIndex(
        (r) => r.desde.getTime() === where.funcionarioId_desde.desde.getTime()
      );
      if (i >= 0) Object.assign(rows[i], update);
      else rows.push(create);
    }
  },
  funcionario: {
    findUnique: async () => ({ modoHomeOffice: false, modoHibridoLocal: false, hibridoDias: [] })
  }
};
(async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d = db as any;
  await registrarMudancaModalidade(
    d,
    "f1",
    { homeOffice: false, hibrido: true, hibridoDias: [1, 3] },
    "2026-11-10"
  );
  ok(
    "grava vigência híbrida com dias",
    rows.length === 2 && rows[1].hibrido && rows[1].hibridoDias.join() === "1,3"
  );
  await registrarMudancaModalidade(
    d,
    "f1",
    { homeOffice: false, hibrido: true, hibridoDias: [3, 1] },
    "2026-11-12"
  );
  ok("mesmos dias: nada novo", rows.length === 2);
  await registrarMudancaModalidade(
    d,
    "f1",
    { homeOffice: false, hibrido: true, hibridoDias: [2] },
    "2026-11-24"
  );
  ok("dias diferentes: nova vigência", rows.length === 3 && rows[2].hibridoDias.join() === "2");
  await registrarMudancaModalidade(
    d,
    "f1",
    { homeOffice: false, hibrido: false, hibridoDias: [2] },
    "2026-12-01"
  );
  ok("volta ao presencial: dias zerados", rows[3].hibridoDias.length === 0 && !rows[3].hibrido);
  await registrarMudancaModalidade(
    d,
    "f1",
    { homeOffice: true, hibrido: true, hibridoDias: [2] },
    "2026-12-05"
  );
  ok(
    "home office vence: híbrido não guarda dias",
    rows[4].homeOffice && rows[4].hibridoDias.length === 0
  );
  console.log(falhas ? `falhas=${falhas}` : "falhas=0");
  process.exit(falhas ? 1 : 0);
})();
