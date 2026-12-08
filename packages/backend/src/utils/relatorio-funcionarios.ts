import { nivelRomano } from "./assessor-historico";

/**
 * Relatório de funcionários (Dashboard → Relatórios PDF/Excel): uma linha por funcionário, com os
 * dados já prontos para exibir. As datas vêm em AAAA-MM-DD (o front formata e ordena).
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

export interface FuncionarioRelatorioEntrada {
  id: string;
  matricula: string | null;
  cpf: string | null;
  cargo: string;
  nivelCargo: string | null;
  categoria: string;
  subcategoria: string | null;
  ativo: boolean;
  section: string | null;
  subsecao: string | null;
  isManager: boolean;
  isFiscal: boolean;
  atividade: string | null;
  modoHomeOffice: boolean;
  modoHibridoLocal: boolean;
  jornadaHorasDia: number;
  emailPessoal: string | null;
  telefone: string | null;
  dataNascimento: Date | null;
  dataAdmissao: Date | null;
  dataDesligamento: Date | null;
  user: { id: string; name: string; email: string; emailReal: string | null };
  gerencia: { id: string; nome: string; responsavelUserId: string | null } | null;
  jornadaPeriodo: { nome: string; jornadaDiariaMin: number } | null;
  enderecoResidencial: {
    cep: string | null;
    logradouro: string | null;
    numero: string | null;
    complemento: string | null;
    bairro: string | null;
    cidade: string | null;
    uf: string | null;
  } | null;
  supervisorEstagio: { ativo: boolean; user: { name: string } | null } | null;
  assessorHistorico: Array<{ nivel: number; vigenciaDesde: Date; vigenciaAte: Date | null }>;
  contatosEmergencia: Array<{ nome: string; parentesco: string; telefone: string }>;
  dependentes: Array<unknown>;
}

const CATEGORIA: Record<string, string> = {
  CONCURSADO: "Efetivo",
  ASSESSOR: "Comissionado",
  ESTAGIARIO: "Estagiário",
  MENOR_APRENDIZ: "Jovem Aprendiz",
  ALTA_ADMINISTRACAO: "Alta Administração"
};
const SUBCATEGORIA: Record<string, string> = {
  PRESIDENTE: "Presidente",
  VICE_PRESIDENTE: "Vice-Presidente",
  SECRETARIO_GERAL: "Secretário-Geral",
  TESOUREIRO: "Tesoureiro",
  SUPERINTENDENTE: "Superintendente",
  OUTROS: "Outros"
};
const NIVEL_CARGO: Record<string, string> = {
  MEDIO: "Médio",
  SUPERIOR: "Superior",
  TECNICO: "Técnico"
};

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

export function formatarCpf(cpf: string | null | undefined): string {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : (cpf ?? "");
}

/** Telefone no padrão "61 9 8112-9319" (celular) ou "61 3333-4444" (fixo). */
export function formatarTelefone(tel: string | null | undefined): string {
  const d = (tel ?? "").replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 2)} ${d[2]} ${d.slice(3, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 2)} ${d.slice(2, 6)}-${d.slice(6)}`;
  return tel ?? "";
}

export function formatarEndereco(e: FuncionarioRelatorioEntrada["enderecoResidencial"]): string {
  if (!e) return "";
  const rua = [e.logradouro, e.numero].filter(Boolean).join(", ");
  const linha1 = [rua, e.complemento].filter(Boolean).join(" ");
  const cidade = [e.cidade, e.uf].filter(Boolean).join("/");
  const cep = (e.cep ?? "").replace(/\D/g, "");
  const cepFmt = cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : "";
  return [linha1, e.bairro, cidade, cepFmt].filter(Boolean).join(" – ");
}

export const minutosEmHoras = (min: number) =>
  `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;

/** Nível de assessor vigente na data (período aberto ou que cobre a data). */
export function nivelAssessorVigente(
  hist: FuncionarioRelatorioEntrada["assessorHistorico"],
  hoje: string
): number | null {
  const vig = hist
    .filter((h) => iso(h.vigenciaDesde) <= hoje && (!h.vigenciaAte || iso(h.vigenciaAte) >= hoje))
    .sort((a, b) => (iso(a.vigenciaDesde) < iso(b.vigenciaDesde) ? 1 : -1));
  return vig[0]?.nivel ?? null;
}

/**
 * Chefe imediato, pela mesma regra das aprovações: estagiário/aprendiz → supervisor de estágio
 * ativo; senão o responsável da gerência; senão o chefe ativo da mesma seção. Nunca a própria pessoa.
 */
export function chefeImediato(
  f: FuncionarioRelatorioEntrada,
  nomePorUserId: Map<string, string>,
  chefePorSecao: Map<string, { userId: string; nome: string }>
): string {
  const estagio = f.categoria === "ESTAGIARIO" || f.categoria === "MENOR_APRENDIZ";
  if (estagio && f.supervisorEstagio?.user?.name && f.supervisorEstagio.ativo !== false) {
    return f.supervisorEstagio.user.name;
  }
  const resp = f.gerencia?.responsavelUserId;
  if (resp && resp !== f.user.id && nomePorUserId.has(resp)) return nomePorUserId.get(resp)!;
  const sec = f.section ? chefePorSecao.get(f.section) : undefined;
  if (sec && sec.userId !== f.user.id) return sec.nome;
  return "";
}

export function montarLinhasRelatorio(
  funcionarios: FuncionarioRelatorioEntrada[],
  hoje: string,
  /** Usuários responsáveis por gerência que não estão entre os funcionários (ex.: só no SSO). */
  outrosUsuarios: Array<{ id: string; name: string }> = []
): LinhaRelatorioFuncionario[] {
  const nomePorUserId = new Map([
    ...outrosUsuarios.map((u) => [u.id, u.name] as const),
    ...funcionarios.map((f) => [f.user.id, f.user.name] as const)
  ]);
  const chefePorSecao = new Map<string, { userId: string; nome: string }>();
  for (const f of funcionarios) {
    if (f.isManager && f.ativo && f.section && !chefePorSecao.has(f.section)) {
      chefePorSecao.set(f.section, { userId: f.user.id, nome: f.user.name });
    }
  }
  return funcionarios.map((f) => {
    const nivel = nivelAssessorVigente(f.assessorHistorico, hoje);
    const sub = f.subcategoria ? SUBCATEGORIA[f.subcategoria] : "";
    const desligado = !f.ativo || (!!f.dataDesligamento && iso(f.dataDesligamento) <= hoje);
    return {
      id: f.id,
      nome: f.user.name,
      matricula: f.matricula ?? "",
      cpf: formatarCpf(f.cpf),
      emailInstitucional: f.user.emailReal ?? f.user.email,
      emailPessoal: f.emailPessoal ?? "",
      telefone: formatarTelefone(f.telefone),
      dataNascimento: iso(f.dataNascimento),
      endereco: formatarEndereco(f.enderecoResidencial),
      categoria: f.categoria,
      categoriaRotulo: (CATEGORIA[f.categoria] ?? f.categoria) + (sub ? ` (${sub})` : ""),
      cargo: f.cargo,
      nivelCargo: f.nivelCargo ? (NIVEL_CARGO[f.nivelCargo] ?? f.nivelCargo) : "",
      dataAdmissao: iso(f.dataAdmissao),
      dataDesligamento: iso(f.dataDesligamento),
      ativo: !desligado,
      situacao: desligado ? "Inativo" : "Ativo",
      lotacaoId: f.gerencia?.id ?? "",
      lotacao: f.gerencia?.nome ?? "",
      subsecao: f.subsecao ?? "",
      ehChefe: f.isManager,
      chefe: chefeImediato(f, nomePorUserId, chefePorSecao),
      jornada: f.jornadaPeriodo?.nome ?? "",
      jornadaDiaria: f.jornadaPeriodo
        ? minutosEmHoras(f.jornadaPeriodo.jornadaDiariaMin)
        : minutosEmHoras(f.jornadaHorasDia * 60),
      modalidade: f.modoHomeOffice ? "Home office" : f.modoHibridoLocal ? "Híbrido" : "Presencial",
      ehAssessor: nivel !== null,
      assessorNivel: nivel !== null ? nivelRomano(nivel) : "",
      atividade:
        f.atividade === "MEIO" ? "Atividade-meio" : f.atividade === "FIM" ? "Atividade-fim" : "",
      ehFiscal: f.isFiscal,
      dependentes: f.dependentes.length,
      contatosEmergencia: f.contatosEmergencia
        .map((c) => `${c.nome} (${c.parentesco}) ${formatarTelefone(c.telefone)}`)
        .join("; ")
    };
  });
}
