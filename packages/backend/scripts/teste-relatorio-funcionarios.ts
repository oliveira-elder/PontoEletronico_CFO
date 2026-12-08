/* Relatório de funcionários (Dashboard → PDF/Excel): montagem das linhas, filtros, ordenação e arquivos. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { writeFileSync } from "fs";
import {
  montarLinhasRelatorio,
  type FuncionarioRelatorioEntrada
} from "../src/utils/relatorio-funcionarios";
import {
  CONFIG_PADRAO,
  COLUNAS_PADRAO,
  COLUNAS_RELATORIO,
  agruparLinhas,
  filtrarLinhas,
  ordenarLinhas,
  resumoFiltros
} from "../../web/src/utils/relatorioFuncionarios";
import {
  gerarPdfRelatorioFuncionarios,
  planilhaRelatorioFuncionarios
} from "../../web/src/utils/relatorioFuncionariosPdf";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const base = (
  p: Partial<FuncionarioRelatorioEntrada> & { id: string; nome: string }
): FuncionarioRelatorioEntrada => ({
  matricula: "100",
  cpf: "12345678909",
  cargo: "Analista",
  nivelCargo: "SUPERIOR",
  categoria: "CONCURSADO",
  subcategoria: null,
  ativo: true,
  section: "gerti",
  subsecao: null,
  isManager: false,
  isFiscal: false,
  atividade: "MEIO",
  modoHomeOffice: false,
  modoHibridoLocal: false,
  jornadaHorasDia: 8,
  emailPessoal: null,
  telefone: "61981129319",
  dataNascimento: null,
  dataAdmissao: d("2020-03-01"),
  dataDesligamento: null,
  user: { id: `u-${p.id}`, name: p.nome, email: `${p.id}@sso`, emailReal: `${p.id}@cfo.org.br` },
  gerencia: { id: "g1", nome: "GERTI", responsavelUserId: "u-chefe" },
  jornadaPeriodo: { nome: "Padrão 8h", jornadaDiariaMin: 480 },
  enderecoResidencial: null,
  supervisorEstagio: null,
  assessorHistorico: [],
  contatosEmergencia: [],
  dependentes: [],
  ...p
});

const funcs: FuncionarioRelatorioEntrada[] = [
  base({
    id: "chefe",
    nome: "João Chefe",
    isManager: true,
    gerencia: { id: "g1", nome: "GERTI", responsavelUserId: "u-chefe" }
  }),
  base({
    id: "ana",
    nome: "Ana Souza",
    enderecoResidencial: {
      cep: "70000000",
      logradouro: "SQS 101 Bloco A",
      numero: "10",
      complemento: "apto 201",
      bairro: "Asa Sul",
      cidade: "Brasília",
      uf: "DF"
    },
    contatosEmergencia: [{ nome: "Diogo", parentesco: "Esposo", telefone: "61981129319" }],
    assessorHistorico: [
      { nivel: 3, vigenciaDesde: d("2024-01-01"), vigenciaAte: null },
      { nivel: 1, vigenciaDesde: d("2020-01-01"), vigenciaAte: d("2023-12-31") }
    ],
    jornadaPeriodo: { nome: "6h", jornadaDiariaMin: 360 }
  }),
  base({
    id: "est",
    nome: "Bruno Estagiário",
    categoria: "ESTAGIARIO",
    atividade: "FIM",
    supervisorEstagio: { ativo: true, user: { name: "Carla Supervisora" } },
    jornadaPeriodo: null,
    jornadaHorasDia: 6,
    gerencia: { id: "g2", nome: "ASCOM", responsavelUserId: null }
  }),
  base({ id: "ex", nome: "Zé Desligado", ativo: false, dataDesligamento: d("2025-01-10") }),
  base({
    id: "pres",
    nome: "Presidente X",
    categoria: "ALTA_ADMINISTRACAO",
    subcategoria: "PRESIDENTE",
    gerencia: null,
    section: null
  })
];

(async () => {
  const linhas = montarLinhasRelatorio(funcs, "2026-12-07");
  const por = (id: string) => linhas.find((l) => l.id === id)!;
  const ana = por("ana");
  confere("CPF formatado", ana.cpf === "123.456.789-09");
  confere("telefone no padrão 61 9 8112-9319", ana.telefone === "61 9 8112-9319");
  confere(
    "endereço montado",
    ana.endereco === "SQS 101 Bloco A, 10 apto 201 – Asa Sul – Brasília/DF – CEP 70000-000"
  );
  confere("e-mail institucional (emailReal)", ana.emailInstitucional === "ana@cfo.org.br");
  confere("assessor: nível vigente em romano", ana.ehAssessor && ana.assessorNivel === "III");
  confere("jornada diária da jornada configurada", ana.jornadaDiaria === "6h00");
  confere("jornada diária sem jornada configurada", por("est").jornadaDiaria === "6h00");
  confere("chefe: responsável da gerência", ana.chefe === "João Chefe");
  confere("chefe: nunca a própria pessoa", por("chefe").chefe === "");
  confere("chefe: estagiário → supervisor", por("est").chefe === "Carla Supervisora");
  confere(
    "atividade-meio/fim",
    ana.atividade === "Atividade-meio" && por("est").atividade === "Atividade-fim"
  );
  confere("contatos de emergência", ana.contatosEmergencia === "Diogo (Esposo) 61 9 8112-9319");
  confere(
    "categoria com subcategoria",
    por("pres").categoriaRotulo === "Alta Administração (Presidente)"
  );
  confere("desligado: inativo", !por("ex").ativo && por("ex").situacao === "Inativo");

  /* Filtros, ordenação e agrupamento. */
  const padrao = filtrarLinhas(linhas, CONFIG_PADRAO);
  confere(
    "padrão: só ativos e sem Alta Administração",
    padrao.length === 3 && !padrao.some((l) => l.id === "ex" || l.id === "pres")
  );
  confere(
    "inativos",
    filtrarLinhas(linhas, { ...CONFIG_PADRAO, situacao: "INATIVOS" })
      .map((l) => l.id)
      .join() === "ex"
  );
  confere(
    "só chefes",
    filtrarLinhas(linhas, { ...CONFIG_PADRAO, soChefes: true })
      .map((l) => l.id)
      .join() === "chefe"
  );
  confere(
    "só assessores",
    filtrarLinhas(linhas, { ...CONFIG_PADRAO, soAssessores: true })
      .map((l) => l.id)
      .join() === "ana"
  );
  confere(
    "atividade-fim",
    filtrarLinhas(linhas, { ...CONFIG_PADRAO, atividade: "FIM" })
      .map((l) => l.id)
      .join() === "est"
  );
  confere(
    "lotação",
    filtrarLinhas(linhas, { ...CONFIG_PADRAO, lotacoes: ["g2"] })
      .map((l) => l.id)
      .join() === "est"
  );
  confere(
    "busca sem acento",
    filtrarLinhas(linhas, { ...CONFIG_PADRAO, busca: "joao" }).length === 1
  );
  const ord = ordenarLinhas(padrao, { ordenacao: "nome", agrupamento: "lotacao" });
  confere(
    "agrupado por lotação e por nome dentro",
    ord.map((l) => l.id).join() === "est,ana,chefe"
  );
  confere(
    "grupos contíguos",
    agruparLinhas(ord, "lotacao")
      .map((g) => `${g.titulo}:${g.linhas.length}`)
      .join() === "ASCOM:1,GERTI:2"
  );
  confere(
    "colunas padrão existem no catálogo",
    COLUNAS_PADRAO.every((k) => COLUNAS_RELATORIO.some((c) => c.chave === k))
  );
  confere("resumo dos filtros", /Ativos/.test(resumoFiltros(CONFIG_PADRAO, new Map())));

  /* Arquivos. */
  const cfg = { ...CONFIG_PADRAO, agrupamento: "lotacao" as const };
  const pl = planilhaRelatorioFuncionarios(ord, cfg);
  confere(
    "planilha: cabeçalho com a coluna do grupo primeiro e uma linha por funcionário",
    pl.linhas[0][0].v === "Lotação" && pl.linhas.length === 4
  );
  const pdf = gerarPdfRelatorioFuncionarios(ord, cfg, {
    geradoPor: "Teste",
    geradoEm: "07/12/2026 16:00",
    filtros: resumoFiltros(cfg, new Map()),
    logo: null
  });
  const bytes = Buffer.from(await pdf.arrayBuffer());
  confere("PDF gerado", bytes.subarray(0, 5).toString() === "%PDF-");
  if (process.env.AMOSTRA) writeFileSync(process.env.AMOSTRA, bytes);

  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
