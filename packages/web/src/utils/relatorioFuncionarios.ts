/**
 * Relatório de funcionários (Dashboard → PDF/Excel): catálogo único de colunas, filtros, ordenação
 * e agrupamento — usado pelo modal, pela planilha e pelo PDF.
 */
export interface LinhaRelatorioFuncionario {
  id: string;
  nome: string;
  matricula: string;
  cpf: string;
  emailInstitucional: string;
  emailPessoal: string;
  telefone: string;
  dataNascimento: string;
  endereco: string;
  categoria: string;
  categoriaRotulo: string;
  cargo: string;
  nivelCargo: string;
  dataAdmissao: string;
  dataDesligamento: string;
  ativo: boolean;
  situacao: string;
  lotacaoId: string;
  lotacao: string;
  subsecao: string;
  ehChefe: boolean;
  chefe: string;
  jornada: string;
  jornadaDiaria: string;
  modalidade: string;
  ehAssessor: boolean;
  assessorNivel: string;
  atividade: string;
  ehFiscal: boolean;
  dependentes: number;
  contatosEmergencia: string;
}

export type GrupoColuna =
  | "Identificação"
  | "Contato"
  | "Vínculo"
  | "Lotação e chefia"
  | "Jornada"
  | "Outros";

export interface ColunaRelatorio {
  chave: string;
  rotulo: string;
  grupo: GrupoColuna;
  /** Peso da largura (PDF) e largura em caracteres (Excel). */
  largura: number;
  valor: (l: LinhaRelatorioFuncionario) => string;
}

const dataBr = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");
const simNao = (b: boolean) => (b ? "Sim" : "Não");

export const COLUNAS_RELATORIO: ColunaRelatorio[] = [
  { chave: "nome", rotulo: "Nome", grupo: "Identificação", largura: 30, valor: (l) => l.nome },
  {
    chave: "matricula",
    rotulo: "Matrícula",
    grupo: "Identificação",
    largura: 11,
    valor: (l) => l.matricula
  },
  { chave: "cpf", rotulo: "CPF", grupo: "Identificação", largura: 15, valor: (l) => l.cpf },
  {
    chave: "dataNascimento",
    rotulo: "Nascimento",
    grupo: "Identificação",
    largura: 12,
    valor: (l) => dataBr(l.dataNascimento)
  },
  {
    chave: "emailInstitucional",
    rotulo: "E-mail",
    grupo: "Contato",
    largura: 28,
    valor: (l) => l.emailInstitucional
  },
  {
    chave: "emailPessoal",
    rotulo: "E-mail pessoal",
    grupo: "Contato",
    largura: 26,
    valor: (l) => l.emailPessoal
  },
  {
    chave: "telefone",
    rotulo: "Telefone",
    grupo: "Contato",
    largura: 15,
    valor: (l) => l.telefone
  },
  {
    chave: "endereco",
    rotulo: "Endereço",
    grupo: "Contato",
    largura: 40,
    valor: (l) => l.endereco
  },
  {
    chave: "contatosEmergencia",
    rotulo: "Contatos de emergência",
    grupo: "Contato",
    largura: 34,
    valor: (l) => l.contatosEmergencia
  },
  {
    chave: "categoria",
    rotulo: "Categoria",
    grupo: "Vínculo",
    largura: 16,
    valor: (l) => l.categoriaRotulo
  },
  { chave: "cargo", rotulo: "Cargo", grupo: "Vínculo", largura: 24, valor: (l) => l.cargo },
  {
    chave: "nivelCargo",
    rotulo: "Nível do cargo",
    grupo: "Vínculo",
    largura: 11,
    valor: (l) => l.nivelCargo
  },
  {
    chave: "dataAdmissao",
    rotulo: "Admissão",
    grupo: "Vínculo",
    largura: 12,
    valor: (l) => dataBr(l.dataAdmissao)
  },
  {
    chave: "dataDesligamento",
    rotulo: "Desligamento",
    grupo: "Vínculo",
    largura: 12,
    valor: (l) => dataBr(l.dataDesligamento)
  },
  { chave: "situacao", rotulo: "Situação", grupo: "Vínculo", largura: 9, valor: (l) => l.situacao },
  {
    chave: "assessor",
    rotulo: "Assessor (nível)",
    grupo: "Vínculo",
    largura: 11,
    valor: (l) => (l.ehAssessor ? `Sim (${l.assessorNivel})` : "Não")
  },
  {
    chave: "lotacao",
    rotulo: "Lotação",
    grupo: "Lotação e chefia",
    largura: 24,
    valor: (l) => l.lotacao
  },
  {
    chave: "subsecao",
    rotulo: "Subseção",
    grupo: "Lotação e chefia",
    largura: 16,
    valor: (l) => l.subsecao
  },
  {
    chave: "ehChefe",
    rotulo: "É chefe?",
    grupo: "Lotação e chefia",
    largura: 8,
    valor: (l) => simNao(l.ehChefe)
  },
  {
    chave: "chefe",
    rotulo: "Chefe imediato",
    grupo: "Lotação e chefia",
    largura: 24,
    valor: (l) => l.chefe
  },
  {
    chave: "jornadaDiaria",
    rotulo: "Jornada diária",
    grupo: "Jornada",
    largura: 10,
    valor: (l) => l.jornadaDiaria
  },
  { chave: "jornada", rotulo: "Jornada", grupo: "Jornada", largura: 18, valor: (l) => l.jornada },
  {
    chave: "modalidade",
    rotulo: "Modalidade",
    grupo: "Jornada",
    largura: 12,
    valor: (l) => l.modalidade
  },
  {
    chave: "atividade",
    rotulo: "Atividade",
    grupo: "Outros",
    largura: 14,
    valor: (l) => l.atividade
  },
  {
    chave: "ehFiscal",
    rotulo: "É fiscal?",
    grupo: "Outros",
    largura: 8,
    valor: (l) => simNao(l.ehFiscal)
  },
  {
    chave: "dependentes",
    rotulo: "Dependentes",
    grupo: "Outros",
    largura: 10,
    valor: (l) => String(l.dependentes)
  }
];

export const GRUPOS_COLUNAS: GrupoColuna[] = [
  "Identificação",
  "Contato",
  "Vínculo",
  "Lotação e chefia",
  "Jornada",
  "Outros"
];

/** Colunas pedidas pelo RH como mínimo do relatório. */
export const COLUNAS_PADRAO = [
  "nome",
  "cpf",
  "emailInstitucional",
  "telefone",
  "endereco",
  "categoria",
  "cargo",
  "dataAdmissao",
  "jornadaDiaria",
  "assessor",
  "chefe",
  "atividade"
];

export const CATEGORIAS_RELATORIO: Array<{ v: string; l: string }> = [
  { v: "CONCURSADO", l: "Efetivo" },
  { v: "ASSESSOR", l: "Comissionado" },
  { v: "ESTAGIARIO", l: "Estagiário" },
  { v: "MENOR_APRENDIZ", l: "Jovem Aprendiz" },
  { v: "ALTA_ADMINISTRACAO", l: "Alta Administração" }
];

export type Ordenacao = "nome" | "lotacao" | "categoria" | "admissao";
export type Agrupamento = "" | "lotacao" | "categoria";

export interface ConfigRelatorio {
  formato: "pdf" | "xlsx";
  titulo: string;
  colunas: string[];
  situacao: "ATIVOS" | "INATIVOS" | "TODOS";
  categorias: string[];
  /** Vazio = todas as lotações. */
  lotacoes: string[];
  atividade: "" | "MEIO" | "FIM";
  soChefes: boolean;
  soAssessores: boolean;
  busca: string;
  ordenacao: Ordenacao;
  agrupamento: Agrupamento;
}

export const CONFIG_PADRAO: ConfigRelatorio = {
  formato: "pdf",
  titulo: "Relatório de funcionários",
  colunas: COLUNAS_PADRAO,
  situacao: "ATIVOS",
  categorias: ["CONCURSADO", "ASSESSOR", "ESTAGIARIO", "MENOR_APRENDIZ"],
  lotacoes: [],
  atividade: "",
  soChefes: false,
  soAssessores: false,
  busca: "",
  ordenacao: "nome",
  agrupamento: ""
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtrarLinhas(
  linhas: LinhaRelatorioFuncionario[],
  c: ConfigRelatorio
): LinhaRelatorioFuncionario[] {
  const busca = semAcento(c.busca.trim());
  return linhas.filter(
    (l) =>
      (c.situacao === "TODOS" || (c.situacao === "ATIVOS") === l.ativo) &&
      c.categorias.includes(l.categoria) &&
      (!c.lotacoes.length || c.lotacoes.includes(l.lotacaoId)) &&
      (!c.atividade ||
        (c.atividade === "MEIO"
          ? l.atividade === "Atividade-meio"
          : l.atividade === "Atividade-fim")) &&
      (!c.soChefes || l.ehChefe) &&
      (!c.soAssessores || l.ehAssessor) &&
      (!busca || semAcento(l.nome).includes(busca))
  );
}

const chaveGrupo = (l: LinhaRelatorioFuncionario, a: Agrupamento) =>
  a === "lotacao" ? l.lotacao || "Sem lotação" : a === "categoria" ? l.categoriaRotulo : "";

/** Ordena (o agrupamento vem primeiro, para os grupos ficarem contíguos). */
export function ordenarLinhas(
  linhas: LinhaRelatorioFuncionario[],
  c: Pick<ConfigRelatorio, "ordenacao" | "agrupamento">
): LinhaRelatorioFuncionario[] {
  const cmp = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
  const crit = (l: LinhaRelatorioFuncionario) =>
    c.ordenacao === "lotacao"
      ? l.lotacao
      : c.ordenacao === "categoria"
        ? l.categoriaRotulo
        : c.ordenacao === "admissao"
          ? l.dataAdmissao || "9999"
          : "";
  return [...linhas].sort(
    (a, b) =>
      cmp(chaveGrupo(a, c.agrupamento), chaveGrupo(b, c.agrupamento)) ||
      cmp(crit(a), crit(b)) ||
      cmp(a.nome, b.nome)
  );
}

/** Linhas em grupos (um único grupo sem título quando não há agrupamento). */
export function agruparLinhas(
  linhas: LinhaRelatorioFuncionario[],
  a: Agrupamento
): Array<{ titulo: string; linhas: LinhaRelatorioFuncionario[] }> {
  if (!a) return [{ titulo: "", linhas }];
  const grupos: Array<{ titulo: string; linhas: LinhaRelatorioFuncionario[] }> = [];
  for (const l of linhas) {
    const t = chaveGrupo(l, a);
    const g = grupos[grupos.length - 1];
    if (g && g.titulo === t) g.linhas.push(l);
    else grupos.push({ titulo: t, linhas: [l] });
  }
  return grupos;
}

export const colunasEscolhidas = (chaves: string[]) =>
  chaves
    .map((k) => COLUNAS_RELATORIO.find((c) => c.chave === k))
    .filter((c): c is ColunaRelatorio => !!c);

/** Texto dos filtros usados (cabeçalho do PDF). */
export function resumoFiltros(c: ConfigRelatorio, nomesLotacao: Map<string, string>): string {
  const partes = [
    c.situacao === "ATIVOS"
      ? "Ativos"
      : c.situacao === "INATIVOS"
        ? "Inativos"
        : "Ativos e inativos",
    c.categorias.length === CATEGORIAS_RELATORIO.length
      ? "todas as categorias"
      : CATEGORIAS_RELATORIO.filter((x) => c.categorias.includes(x.v))
          .map((x) => x.l)
          .join(", ")
  ];
  if (c.lotacoes.length) {
    partes.push(c.lotacoes.map((id) => nomesLotacao.get(id) ?? id).join(", "));
  }
  if (c.atividade) partes.push(c.atividade === "MEIO" ? "atividade-meio" : "atividade-fim");
  if (c.soChefes) partes.push("só chefes");
  if (c.soAssessores) partes.push("só assessores");
  if (c.busca.trim()) partes.push(`nome contém "${c.busca.trim()}"`);
  return partes.join(" · ");
}

export const nomeArquivoRelatorio = (ext: "pdf" | "xlsx", hojeIso: string) =>
  `relatorio_funcionarios_${hojeIso}.${ext}`;
