import { diaSemObrigacaoPonto, funcionarioSemRegistroPonto } from "../src/utils/categoria-jornada";
import {
  excecaoVigenteEm,
  resolverExcecaoRegistroPonto
} from "../src/utils/registro-ponto-excecao";
import { antecipaInicioExcecaoRegistroPonto } from "../src/utils/categoria-historico";
import { hojeBrasiliaISO } from "../src/utils/horario-brasilia";
import { datasCorteMudancaSituacao } from "../src/utils/categoria-historico";

let falhas = 0;
function ok(c: boolean, m: string) {
  console.log(`${c ? "OK  " : "FALHA"} ${m}`);
  if (!c) falhas++;
}
const base = { categoria: "ASSESSOR", isManager: false, isFiscal: false };

ok(
  funcionarioSemRegistroPonto({ ...base, registroPontoObrigatorio: null }),
  "padrão: comissionado não registra"
);
ok(
  !funcionarioSemRegistroPonto({ ...base, registroPontoObrigatorio: true }),
  "marcado: comissionado registra"
);
ok(
  !funcionarioSemRegistroPonto({ ...base, isManager: true, registroPontoObrigatorio: true }),
  "marcado + chefe: registra"
);
ok(
  funcionarioSemRegistroPonto({ ...base, registroPontoObrigatorio: false }),
  "override false segue isento"
);

/* Exceção ligada em 2026-11-17: o serviço usa o dia anterior como referência, então o ponto vale já no dia 17. */
const corte = datasCorteMudancaSituacao(
  { ...base, registroPontoObrigatorio: null },
  { ...base, registroPontoObrigatorio: true },
  "2026-11-16"
);
const historico = [
  {
    categoria: "ASSESSOR",
    isFiscal: false,
    registroPontoObrigatorio: null,
    vigenciaDesde: "2026-01-01",
    vigenciaAte: corte.ateAnterior
  },
  {
    categoria: "ASSESSOR",
    isFiscal: false,
    registroPontoObrigatorio: true,
    vigenciaDesde: corte.desdeNova,
    vigenciaAte: null
  }
];
const opts = {
  historico,
  categoriaAtual: "ASSESSOR",
  isManagerAtual: false,
  isFiscalAtual: false,
  registroPontoObrigatorioAtual: true,
  pontoObrigatorioDesde: corte.desdeNova
};
ok(!diaSemObrigacaoPonto("2026-11-17", opts), "dia de início já é obrigatório");
ok(diaSemObrigacaoPonto("2026-11-16", opts), "dia anterior ao início segue isento");
ok(!diaSemObrigacaoPonto("2026-11-18", opts), "dias seguintes: pode registrar");
ok(!diaSemObrigacaoPonto("2026-12-05", opts), "dias futuros: pode registrar");
ok(diaSemObrigacaoPonto("2026-11-10", opts), "dias antes da marcação seguem isentos");

/* Desmarcou: volta a isento. */
const opts2 = {
  ...opts,
  registroPontoObrigatorioAtual: null,
  historico: [{ ...historico[0], vigenciaAte: null }]
};
ok(
  diaSemObrigacaoPonto("2026-12-05", { ...opts2, pontoObrigatorioDesde: null }),
  "desmarcado: volta a não registrar"
);
/* Período início/fim. */
ok(excecaoVigenteEm("2026-11-20", "2026-11-20", "2026-11-25"), "no dia de início vale");
ok(excecaoVigenteEm("2026-11-25", "2026-11-20", "2026-11-25"), "no dia de fim ainda vale");
ok(!excecaoVigenteEm("2026-11-26", "2026-11-20", "2026-11-25"), "depois do fim não vale");
ok(!excecaoVigenteEm("2026-11-19", "2026-11-20", null), "antes do início não vale");
ok(excecaoVigenteEm("2027-05-01", "2026-11-20", null), "sem fim vale indefinidamente");
const hoje = "2026-11-17";
const r1 = resolverExcecaoRegistroPonto({ marcado: true, hoje });
ok(!("erro" in r1) && r1.inicio === hoje && r1.efetivo, "sem datas: começa hoje");
const r2 = resolverExcecaoRegistroPonto({ marcado: true, inicio: "2026-12-01", hoje });
ok(!("erro" in r2) && !r2.efetivo, "início futuro: ainda não efetivo");
const r3 = resolverExcecaoRegistroPonto({
  marcado: true,
  inicio: "2026-11-01",
  fim: "2026-11-10",
  hoje
});
ok(!("erro" in r3) && !r3.efetivo, "período encerrado: não efetivo");
ok(
  "erro" in
    resolverExcecaoRegistroPonto({ marcado: true, inicio: "2026-11-10", fim: "2026-11-05", hoje }),
  "fim antes do início: erro"
);
ok(
  "erro" in resolverExcecaoRegistroPonto({ marcado: true, inicio: "2026-02-30", hoje }),
  "data inexistente: erro"
);
const r4 = resolverExcecaoRegistroPonto({ marcado: false, inicio: "2026-11-10", hoje });
ok(!("erro" in r4) && r4.inicio === null && !r4.efetivo, "desmarcado: limpa datas");

/* Realinha exceção gravada pela regra antiga (vigência começando amanhã). */
async function realinhar() {
  const hoje = hojeBrasiliaISO();
  const amanha = new Date(`${hoje}T12:00:00-03:00`);
  amanha.setDate(amanha.getDate() + 1);
  const d = (x: Date) => x.toISOString().slice(0, 10);
  const linhas = [
    {
      id: "a",
      vigenciaDesde: new Date("2026-01-01T12:00:00-03:00"),
      vigenciaAte: amanha,
      registroPontoObrigatorio: null
    },
    {
      id: "b",
      vigenciaDesde: amanha,
      vigenciaAte: null,
      registroPontoObrigatorio: true as boolean | null
    }
  ];
  const db = {
    funcionarioCategoriaHistorico: {
      findFirst: async () => linhas[1],
      updateMany: async ({ data }: { data: { vigenciaAte: Date } }) => {
        if (linhas[0].vigenciaAte >= data.vigenciaAte) linhas[0].vigenciaAte = data.vigenciaAte;
      },
      update: async ({ data }: { data: { vigenciaDesde: Date } }) => {
        linhas[1].vigenciaDesde = data.vigenciaDesde;
      }
    },
    funcionario: { updateMany: async () => undefined }
  };
  const mudou = await antecipaInicioExcecaoRegistroPonto(db as never, "f1");
  ok(
    mudou && d(linhas[1].vigenciaDesde) === hoje,
    "vigência que começava amanhã passa a começar hoje"
  );
  ok(d(linhas[0].vigenciaAte) < hoje, "vigência anterior termina antes de hoje (sem sobreposição)");
  const de2 = await antecipaInicioExcecaoRegistroPonto(db as never, "f1");
  ok(!de2, "já começando hoje: nada a fazer");
}

void realinhar().then(() => {
  console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
  process.exit(falhas ? 1 : 0);
});
