/* Adiantamento do 13º por período: janela 01/01–21/05, um só período, e ajuste ao remontar. Sem banco. */
import {
  aplicarAdiantamento13,
  ajustarAdiantamento13AoRemontar,
  situacoesAdiantamento13,
  periodoPodeAdiantar13,
  resolverAdiantamento13
} from "../src/utils/ferias-adiantamento13";
import { remontarPeriodos } from "../src/utils/ferias-periodos";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

confere("janela: 01/01 a 21/05 cabe", periodoPodeAdiantar13("2027-01-01", "2027-05-21"));
confere("janela: dentro do intervalo", periodoPodeAdiantar13("2027-03-29", "2027-04-02"));
confere("janela: termina depois de 21/05", !periodoPodeAdiantar13("2027-05-10", "2027-05-22"));
confere("janela: começa em 31/12", !periodoPodeAdiantar13("2026-12-31", "2027-01-05"));
confere("janela: vira o ano", !periodoPodeAdiantar13("2026-12-20", "2027-01-10"));
confere("janela: julho", !periodoPodeAdiantar13("2027-07-10", "2027-07-20"));
confere("janela: vale em qualquer ano", periodoPodeAdiantar13("2031-02-01", "2031-02-10"));
confere("janela: data inválida", !periodoPodeAdiantar13("", "2027-02-10"));

const ps = [
  { inicio: "2027-03-29", fim: "2027-04-02" },
  { inicio: "2027-09-08", fim: "2027-09-21" }
];
const ok = resolverAdiantamento13({ periodo: ps[0], periodos: ps });
confere(
  "período válido grava período e true",
  !ok.erro && ok.campos.adiantamento13 === true && !!ok.campos.adiantamento13Periodo
);
const fora = resolverAdiantamento13({ periodo: ps[1], periodos: ps });
confere("período fora da janela é recusado", !!fora.erro);
const alheio = resolverAdiantamento13({
  periodo: { inicio: "2027-02-01", fim: "2027-02-05" },
  periodos: ps
});
confere("período que não é da solicitação é recusado", !!alheio.erro);
confere(
  "true sem período é recusado",
  !!resolverAdiantamento13({ adiantamento13: true, periodos: ps }).erro
);
confere(
  "false é aceito",
  resolverAdiantamento13({ adiantamento13: false, periodos: ps }).campos.adiantamento13 === false
);
confere(
  "nada informado não grava nada",
  Object.keys(resolverAdiantamento13({ periodos: ps }).campos).length === 0
);
const isoPeriodo = resolverAdiantamento13({
  periodo: { dataInicio: "2027-03-29T03:00:00.000Z", dataFim: "2027-04-02T23:59:59.000Z" },
  periodos: ps
});
confere("aceita dataInicio/dataFim com a data civil", !isoPeriodo.erro);

const meta = { adiantamento13: true, adiantamento13Periodo: ps[0], periodos: [] };
confere("mantém se o período continua", ajustarAdiantamento13AoRemontar(meta, ps) === meta);
const sem = ajustarAdiantamento13AoRemontar(meta, [ps[1]]) as Record<string, unknown>;
confere(
  "período saiu: fica Não",
  sem.adiantamento13 === false && !("adiantamento13Periodo" in sem)
);

const trocado = aplicarAdiantamento13(meta, null, ps);
confere(
  "null limpa o adiantamento",
  !(trocado.meta as Record<string, unknown>).adiantamento13Periodo
);
confere("undefined não muda", aplicarAdiantamento13(meta, undefined, ps).meta === meta);
confere(
  "troca de período fora da janela é recusada",
  !!aplicarAdiantamento13(meta, ps[1], ps).erro
);

const orig = {
  periodos: [
    { dataInicio: "2027-03-29T03:00:00.000Z", dataFim: "2027-04-03T02:59:59.999Z", dias: 5 },
    { dataInicio: "2027-09-08T03:00:00.000Z", dataFim: "2027-09-22T02:59:59.999Z", dias: 14 }
  ],
  adiantamento13: true,
  adiantamento13Periodo: ps[0]
};
const igual = remontarPeriodos(orig, ps).meta as Record<string, unknown>;
confere("remontar com o mesmo período mantém o adiantamento", !!igual.adiantamento13Periodo);
const mudou = remontarPeriodos(orig, [{ inicio: "2027-03-30", fim: "2027-04-03" }, ps[1]])
  .meta as Record<string, unknown>;
confere("remontar alterando o período marcado remove o adiantamento", !mudou.adiantamento13Periodo);

const sits = (m: Record<string, unknown>, lista = ps) =>
  situacoesAdiantamento13(m, lista)
    .map((x) => x.situacao)
    .join(",");
confere(
  "por período: marcado",
  sits({ adiantamento13: true, adiantamento13Periodo: ps[0] }) === "SIM,NAO"
);
confere("por período: geral Sim, um só possível", sits({ adiantamento13: true }) === "SIM,NAO");
confere(
  "por período: geral Sim, dois possíveis (caso da planilha)",
  sits({ adiantamento13: true }, [
    { inicio: "2026-09-16", fim: "2026-10-05" },
    { inicio: "2027-01-04", fim: "2027-01-08" },
    { inicio: "2027-01-11", fim: "2027-01-15" }
  ]) === "NAO,A_DEFINIR,A_DEFINIR"
);
confere(
  "por período: geral Sim, nenhum possível",
  sits({ adiantamento13: true }, [ps[1]]) === "A_DEFINIR"
);
confere("por período: geral Não", sits({ adiantamento13: false }) === "NAO,NAO");
confere("por período: sem informação", sits({}) === "NAO_INFORMADO,NAO");

console.log(`falhas=${falhas}`);
process.exit(falhas ? 1 : 0);
