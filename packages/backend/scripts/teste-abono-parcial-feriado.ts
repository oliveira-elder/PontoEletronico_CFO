import { ehAbonoParcial, ehDiaAbonado, rotuloDiaParcial } from "../src/utils/feriado-rotulo";
import { FeriadoConfigService } from "../src/modules/ponto/feriado-config.service";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};

ok("abono integral é dia abonado", ehDiaAbonado({ tipo: "ABONO", marcoHorario: null }));
ok(
  "abono parcial NÃO é dia inteiro abonado",
  !ehDiaAbonado({ tipo: "ABONO", marcoHorario: "12:00" })
);
ok("abono parcial reconhecido", ehAbonoParcial({ tipo: "ABONO", marcoHorario: "12:00" }));
ok(
  "feriado não é abono",
  !ehDiaAbonado({ tipo: "NACIONAL" }) &&
    !ehAbonoParcial({ tipo: "NACIONAL", marcoHorario: "12:00" })
);
ok(
  "rótulo abono parcial",
  rotuloDiaParcial({
    nome: "Recesso",
    tipo: "ABONO",
    marcoHorario: "12:00",
    marcoLado: "DEPOIS"
  }) === "Abono parcial: Recesso (após 12:00)"
);
ok(
  "rótulo feriado parcial legado",
  rotuloDiaParcial({ nome: "X", tipo: "MANUAL", marcoHorario: "12:00", marcoLado: "ANTES" }) ===
    "Feriado parcial: X (até 12:00)"
);

/* Serviço com Prisma simulado. */
const gravados: Record<string, unknown>[] = [];
const existente = {
  id: "1",
  tipo: "MANUAL",
  marcoHorario: null as string | null,
  marcoLado: null as string | null
};
const prisma = {
  feriadoConfig: {
    create: async ({ data }: { data: Record<string, unknown> }) => (gravados.push(data), data),
    findUnique: async ({ where }: { where: { data?: Date } }) =>
      where.data
        ? where.data.toISOString().startsWith("2026-12-25")
          ? { id: "outro", nome: "Natal" }
          : null
        : existente,
    update: async ({ data }: { data: Record<string, unknown> }) => (gravados.push(data), data)
  }
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const svc = new FeriadoConfigService(prisma as any);
(async () => {
  await svc.criar({
    data: "2026-12-24",
    nome: "Recesso",
    tipo: "ABONO",
    marcoHorario: "12:00",
    marcoLado: "DEPOIS"
  });
  ok(
    "cria abono parcial com marco",
    gravados[0].marcoHorario === "12:00" &&
      gravados[0].marcoLado === "DEPOIS" &&
      gravados[0].bloqueiaRegistro === true
  );
  await svc.criar({
    data: "2026-12-25",
    nome: "Natal",
    tipo: "NACIONAL",
    marcoHorario: "12:00",
    marcoLado: "DEPOIS"
  });
  ok(
    "feriado convencional novo ignora marco (sempre dia inteiro)",
    gravados[1].marcoHorario === null && gravados[1].marcoLado === null
  );
  await svc.criar({ data: "2026-12-26", nome: "Recesso 2", tipo: "ABONO" });
  ok("abono integral sem marco", gravados[2].marcoHorario === null);
  let erro = "";
  try {
    await svc.criar({
      data: "2026-12-27",
      nome: "R",
      tipo: "ABONO",
      marcoHorario: "25:00",
      marcoLado: "DEPOIS"
    });
  } catch (e) {
    erro = (e as Error).message;
  }
  ok("horário inválido recusado", /inválido/.test(erro));
  erro = "";
  try {
    await svc.criar({ data: "2026-12-27", nome: "R", tipo: "ABONO", marcoHorario: "12:00" });
  } catch (e) {
    erro = (e as Error).message;
  }
  ok("abono parcial sem lado recusado", /antes ou depois/.test(erro));
  await svc.atualizar("1", { tipo: "ABONO", marcoHorario: "13:30", marcoLado: "ANTES" });
  ok(
    "converter feriado em abono parcial",
    gravados[3].marcoHorario === "13:30" && gravados[3].marcoLado === "ANTES"
  );
  await svc.atualizar("1", { tipo: "NACIONAL", marcoHorario: "13:30", marcoLado: "ANTES" });
  ok("feriado convencional sem marco prévio: marco descartado", gravados[4].marcoHorario === null);
  await svc.atualizar("1", { data: "2026-12-23" });
  ok(
    "muda a data da configuração",
    (gravados.at(-1)!.data as Date).toISOString().startsWith("2026-12-23")
  );
  const e4 = await svc.atualizar("1", { data: "2026-12-25" }).catch((e: Error) => e.message);
  ok("data já ocupada recusada", /Já existe uma configuração/.test(String(e4)));
  const e5 = await svc.atualizar("1", { data: "2026-02-31" }).catch((e: Error) => e.message);
  ok("data impossível recusada", /Data inválida/.test(String(e5)));
  console.log(falhas ? `falhas=${falhas}` : "falhas=0");
  process.exit(falhas ? 1 : 0);
})();
