/**
 * Atalhos por evento de notificação/e-mail.
 * Links de e-mail apontam só para a home (SSO); o caminho no app é descritivo.
 */
export interface AtalhoEvento {
  /**
   * Rota interna (uso in-app / referência). Não usar como deep link em e-mail.
   */
  path: string;
  /** Rótulo curto do evento */
  label: string;
  /** Caminho descritivo no menu do sistema (exibido no e-mail/notificação) */
  caminho: string;
}

export const ATALHOS_EVENTO: Record<string, AtalhoEvento> = {
  ASSINAR_QUADRO: {
    path: "/ponto/historico",
    label: "Histórico — Assinar Quadro",
    caminho: "Histórico → mês da folha → Assinar Quadro"
  },
  FOLHA_PONTO_CORRECAO_PENDENTE: {
    path: "/ponto/historico",
    label: "Histórico — Folha de ponto",
    caminho: "Histórico → mês da folha → dias Inconsistentes"
  },
  ASSINAR_QUADRO_GESTOR: {
    path: "/ponto/aprovacoes?etapa=assinaturas",
    label: "Aprovações — Assinaturas de Quadro",
    caminho: "Aprovações → Assinaturas de Quadro"
  },
  ASSINATURA_CONCLUIDA: {
    path: "/ponto/folhas-assinadas",
    label: "Folhas assinadas",
    caminho: "Folhas assinadas"
  },
  FERIAS_OBRIGATORIO: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Férias",
    caminho: "Solicitações → aba Férias"
  },
  SOLICITACAO_APROVADA: {
    path: "/ponto/solicitacoes",
    label: "Solicitações",
    caminho: "Solicitações"
  },
  SOLICITACAO_RECUSADA: {
    path: "/ponto/solicitacoes",
    label: "Solicitações",
    caminho: "Solicitações"
  },
  SOLICITACAO_DEVOLVIDA: {
    path: "/ponto/solicitacoes",
    label: "Solicitações",
    caminho: "Solicitações → solicitação devolvida"
  },
  BANCO_HORAS_VENCIMENTO: {
    path: "/ponto/banco-horas",
    label: "Banco de Horas",
    caminho: "Início → Banco de Horas"
  },
  BANCO_HORAS_LIBERADO: {
    path: "/ponto/banco-horas",
    label: "Banco de Horas",
    caminho: "Início → Banco de Horas"
  },
  BANCO_HORAS_LIBERADO_VENCENDO: {
    path: "/ponto/banco-horas",
    label: "Banco de Horas",
    caminho: "Início → Banco de Horas"
  },
  SOLICITACAO_NOVA_GESTOR: {
    path: "/ponto/aprovacoes?etapa=gestor",
    label: "Aprovações — Chefe de Área",
    caminho: "Aprovações → Chefe de Área"
  },
  SOLICITACAO_AGUARDANDO_RH: {
    path: "/ponto/aprovacoes?etapa=rh",
    label: "Aprovações — RH",
    caminho: "Aprovações → RH"
  },
  SOLICITACAO_CRIADA_PELO_RH: {
    path: "/ponto/solicitacoes",
    label: "Solicitações",
    caminho: "Solicitações (chefe: Aprovações → Chefe de Área)"
  },
  RH_DOCUMENTO_ENVIADO: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Aguardando seu documento",
    caminho: "Solicitações → solicitação “Aguardando seu documento”"
  },
  DOCUMENTO_RETORNO_PENDENTE: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Aguardando seu documento",
    caminho: "Solicitações → solicitação “Aguardando seu documento”"
  },
  FERIAS_DOCUMENTO_ASSINAR: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Férias",
    caminho: "Solicitações → aba Férias (assinar documentos)"
  },
  FERIAS_RODADA_ASSINAR: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Férias",
    caminho: "Solicitações → aba Férias (assinar documentos)"
  },
  FERIAS_REGISTRADA_ECNPJ: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Férias",
    caminho: "Solicitações → aba Férias"
  },
  FERIAS_REAGENDAR: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Férias",
    caminho: "Solicitações → aba Férias (reagendar)"
  },
  FERIAS_RH: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Férias",
    caminho: "Solicitações → aba Férias (chefe: Aprovações → Férias)"
  },
  FERIAS_DOCUMENTO_VENCIDO: {
    path: "/ponto/aprovacoes?etapa=ferias",
    label: "Aprovações — Férias",
    caminho: "Aprovações → Férias → Aguardando documentos"
  },
  FERIAS_RODADA_PENDENTE_RH: {
    path: "/ponto/aprovacoes?etapa=ferias",
    label: "Aprovações — Férias",
    caminho: "Aprovações → Férias (anexar Aviso e Recibo do período)"
  },
  REGISTRO_PONTO: {
    path: "/ponto/aprovacoes",
    label: "Aprovações",
    caminho: "Aprovações"
  },
  AFASTAMENTO_REGISTRADO: {
    path: "/ponto/historico",
    label: "Histórico",
    caminho: "Histórico"
  },
  PERIODO_FECHADO: {
    path: "/ponto/historico",
    label: "Histórico",
    caminho: "Histórico"
  },
  REQUISICAO_RH: {
    path: "/ponto/minhas-requisicoes",
    label: "Minhas Requisições do RH",
    caminho: "Início → Minhas Requisições do RH"
  },
  EXAME_OCUPACIONAL_A_VENCER: {
    path: "/ponto/minhas-requisicoes",
    label: "Minhas Requisições do RH",
    caminho: "Início → Minhas Requisições do RH (RH: Auditoria → Saúde Ocupacional)"
  },
  EXAME_OCUPACIONAL_VENCIDO: {
    path: "/ponto/minhas-requisicoes",
    label: "Minhas Requisições do RH",
    caminho: "Início → Minhas Requisições do RH (RH: Auditoria → Saúde Ocupacional)"
  },
  EXAME_OCUPACIONAL_DEVOLVIDO: {
    path: "/ponto/minhas-requisicoes",
    label: "Minhas Requisições do RH",
    caminho: "Início → Minhas Requisições do RH"
  },
  EXAME_OCUPACIONAL_ENVIADO: {
    path: "/ponto/auditoria",
    label: "Auditoria — Saúde Ocupacional",
    caminho: "Auditoria → Saúde Ocupacional"
  },
  FECHAMENTO_BANCO_MUDANCA_SITUACAO: {
    path: "/ponto/auditoria",
    label: "Auditoria — Banco de Horas",
    caminho: "Auditoria → Funcionários → Ver detalhes → Banco de Horas"
  },
  PAPEL_CRITICO_DESATIVADO: {
    path: "/ponto/gestao",
    label: "Gestão",
    caminho: "Gestão"
  },
  REGISTRO_PONTO_INCOMPLETO: {
    path: "/ponto/solicitacoes",
    label: "Solicitações — Correção de ponto",
    caminho: "Solicitações → Nova solicitação → Correção de ponto"
  },
  SELO_ICP_VENCENDO: {
    path: "/ponto/configuracoes",
    label: "Configurações — Instituição",
    caminho: "Configurações → Instituição → Certificado e-CNPJ A1"
  },
  SUPER_ADMIN_CONCEDIDO: {
    path: "/ponto/sistema?aba=sa",
    label: "Start / Super Admin",
    caminho: "Start / Super Admin → Super Administradores"
  },
  SUPER_ADMIN_REVOGADO: {
    path: "/ponto/sistema?aba=sa",
    label: "Start / Super Admin",
    caminho: "Start / Super Admin → Super Administradores"
  },
  SISTEMA_START_SOLICITADO: {
    path: "/ponto/aprovacoes",
    label: "Aprovações — Start do Sistema",
    caminho: "Aprovações → Start do Sistema"
  },
  SISTEMA_START_AGUARDANDO_RH: {
    path: "/ponto/aprovacoes",
    label: "Aprovações — Start do Sistema",
    caminho: "Aprovações → Start do Sistema"
  },
  SISTEMA_START_APROVADO: {
    path: "/ponto/sistema?aba=start",
    label: "Start / Super Admin — Start",
    caminho: "Start / Super Admin → Start do Sistema"
  },
  SISTEMA_START_REJEITADO: {
    path: "/ponto/sistema?aba=start",
    label: "Start / Super Admin — Start",
    caminho: "Start / Super Admin → Start do Sistema"
  }
};

/** URL pública do frontend (home) usada em links de e-mail. */
export function getAppBaseUrl(): string {
  return (
    process.env.APP_BASE_URL ??
    process.env.VITE_APP_BASE_URL ??
    "https://ponto.cfo.org.br"
  ).replace(/\/$/, "");
}

/** Home do sistema com barra final — único link válido via SSO. */
export function urlHomeSistema(): string {
  return `${getAppBaseUrl()}/`;
}

/**
 * @deprecated Preferir urlHomeSistema() em e-mails.
 * Deep link absoluto para o evento (notificações in-app).
 */
export function urlAtalhoEvento(eventoId: string): string | null {
  const atalho = ATALHOS_EVENTO[eventoId];
  if (!atalho) return null;
  return `${getAppBaseUrl()}${atalho.path}`;
}

/**
 * E-mail: anexa home (SSO) + caminho descritivo no menu.
 * Evita duplicar quando o bloco já estiver presente.
 */
export function anexarAtalhoEmailAoCorpo(corpo: string, eventoId?: string | null): string {
  if (!eventoId) return corpo;
  const atalho = ATALHOS_EVENTO[eventoId];
  if (!atalho) return corpo;

  if (
    corpo.includes("Acesse o sistema:") ||
    corpo.includes("Caminho para correção") ||
    corpo.includes(`Caminho: ${atalho.caminho}`)
  ) {
    return corpo;
  }

  if (eventoId === "REGISTRO_PONTO_INCOMPLETO") {
    return (
      `${corpo}\n\nAcesse o sistema: ${urlHomeSistema()}\n` +
      `Caminho para correção de ponto: Solicitações → Nova solicitação → Correção de ponto\n` +
      `Caminho para envio de atestado: Solicitações → Nova solicitação → Atestado médico`
    );
  }

  return `${corpo}\n\nAcesse o sistema: ${urlHomeSistema()}\nCaminho: ${atalho.caminho}`;
}

/**
 * Notificação in-app: anexa deep link (usuário já autenticado).
 * Evita duplicar quando o link já estiver presente.
 */
export function anexarAtalhoNotificacaoAoCorpo(corpo: string, eventoId?: string | null): string {
  if (!eventoId) return corpo;
  const atalho = ATALHOS_EVENTO[eventoId];
  if (!atalho) return corpo;

  const url = `${getAppBaseUrl()}${atalho.path}`;
  if (corpo.includes(url) || corpo.includes(atalho.path)) return corpo;

  return `${corpo}\n\nAtalho — ${atalho.label}:\n${url}`;
}

/** @deprecated Use anexarAtalhoEmailAoCorpo ou anexarAtalhoNotificacaoAoCorpo. */
export function anexarAtalhoAoCorpo(corpo: string, eventoId?: string | null): string {
  return anexarAtalhoEmailAoCorpo(corpo, eventoId);
}

/** Converte corpo plain text em HTML, transformando URLs em links clicáveis. */
export function corpoParaHtmlEmail(corpo: string): string {
  const escaped = corpo.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const comDestaque = escaped.replace(
    /(^|\n)(ATENÇÃO:[^\n]*)/g,
    `$1<div style="margin:16px 0;padding:12px 14px;background:#FEF3C7;border:1px solid #D97706;border-left:4px solid #B45309;border-radius:8px;color:#92400E;font-weight:700;line-height:1.45;">$2</div>`
  );

  const comQuebras = comDestaque.replace(/\n/g, "<br>");

  return comQuebras.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#7a1e26;text-decoration:underline;">$1</a>'
  );
}
