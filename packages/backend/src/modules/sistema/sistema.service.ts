import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { NotificacaoService } from "../notificacao/notificacao.service";
import {
  findGerenciaGerti,
  isGerenciaGerti,
  isGerenciaGertiSlug
} from "../../common/gerencia-gerti.util";
import { findGerenciaRh } from "../../common/gerencia-rh.util";
import { isSuperAdminIdentity, superAdminUsernamesFromEnv } from "../../utils/super-admin";
import { chaveMarcoUnico } from "../../utils/banco-horas-marco";
import { erroMesStart, faixaMesStart } from "../../utils/inicio-producao";
import { dataCivilISO, hojeBrasiliaISO, intervaloDiaBrasilia } from "../../utils/horario-brasilia";

const SUPER_ADMINS_ENV = superAdminUsernamesFromEnv(process.env.SUPER_ADMIN_USERNAMES);

type Destinatario = {
  externalId: string | null;
  email: string | null;
  emailReal?: string | null;
};

/** Departamento de TI (a "GERTI"): sigla/nome antigos ou o nome atual do departamento. */
function ehGerenciaTi(g: { nome?: string | null; sigla?: string | null }): boolean {
  if (isGerenciaGerti(g)) return true;
  const n = (s: string | null | undefined) =>
    (s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  const nome = n(g.nome);
  return (
    n(g.sigla) === "ddt" ||
    /\bdepartamento de ti\b/.test(nome) ||
    nome.includes("tecnologia da informacao")
  );
}

@Injectable()
export class SistemaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificacao: NotificacaoService
  ) {}

  /* ─── Helpers ─── */

  private async getDataInicioProducao(): Promise<string | null> {
    const cfg = await this.prisma.configuracaoSistema.findUnique({
      where: { id: "singleton" },
      select: { dataInicioProducao: true }
    });
    return cfg?.dataInicioProducao ? dataCivilISO(cfg.dataInicioProducao) : null;
  }

  /**
   * Departamento real da GERTI (TI) ou do RH. Há cadastros antigos com o mesmo nome e sem ninguém
   * lotado (ex.: "GERTI" e "Departamento de TI"): vale o que tem mais funcionários ativos.
   */
  private async findGerenciaByKind(kind: "gerti" | "rh") {
    const gerencias = await this.prisma.gerencia.findMany({
      where: { ativa: true },
      select: {
        id: true,
        nome: true,
        sigla: true,
        responsavelUserId: true,
        _count: { select: { funcionarios: { where: { ativo: true } } } }
      }
    });
    const candidatas = gerencias.filter((g) =>
      kind === "gerti" ? ehGerenciaTi(g) : !!findGerenciaRh([g])
    );
    if (!candidatas.length) {
      return kind === "gerti" ? findGerenciaGerti(gerencias) : findGerenciaRh(gerencias);
    }
    return [...candidatas].sort((a, b) => b._count.funcionarios - a._count.funcionarios)[0];
  }

  /**
   * Quem decide pela gerência: o(s) chefe(s) cadastrado(s) nela (como o João Dias na TI e o
   * Giovanni no RH) e o substituto ativo; sem chefe cadastrado, o responsável informado na gerência.
   */
  private async resolveAprovadoresUserIds(gerenciaId: string): Promise<Set<string>> {
    const ids = new Set<string>();
    const chefes = await this.prisma.funcionario.findMany({
      where: { gerenciaId, ativo: true, isManager: true },
      select: { userId: true }
    });
    for (const c of chefes) if (c.userId) ids.add(c.userId);
    if (!ids.size) {
      const g = await this.prisma.gerencia.findUnique({
        where: { id: gerenciaId },
        select: { responsavelUserId: true }
      });
      if (g?.responsavelUserId) ids.add(g.responsavelUserId);
    }

    const hoje = new Date();
    const substitutos = await this.prisma.gerenteSubstituicao.findMany({
      where: {
        gerenciaId,
        status: "ATIVA",
        dataInicio: { lte: hoje },
        dataFim: { gte: hoje }
      },
      select: {
        substituto: { select: { userId: true } }
      }
    });
    for (const s of substitutos) {
      if (s.substituto?.userId) ids.add(s.substituto.userId);
    }
    return ids;
  }

  private async userToDest(userId: string): Promise<Destinatario | null> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        externalId: true,
        email: true,
        emailReal: true,
        funcionario: { select: { matricula: true } }
      }
    });
    if (!u) return null;
    return this.enriquecerEmailDest(u);
  }

  /** Prefere emailReal; se só houver e-mail SSO mascarado, deriva matricula@domínio. */
  private enriquecerEmailDest(u: {
    externalId: string | null;
    email: string | null;
    emailReal?: string | null;
    funcionario?: { matricula?: string | null } | null;
  }): Destinatario {
    const fake = new Set(["sso.local", "pending.local"]);
    let emailReal = u.emailReal ?? null;
    if (!emailReal) {
      const domain = (u.email ?? "").split("@")[1]?.toLowerCase() ?? "";
      const local =
        u.funcionario?.matricula?.trim() || (u.email?.includes("@") ? u.email.split("@")[0] : null);
      if (local && fake.has(domain)) {
        emailReal = `${local}@${process.env.REAL_EMAIL_DOMAIN ?? "cfo.org.br"}`;
      }
    }
    return {
      externalId: u.externalId,
      email: u.email,
      emailReal
    };
  }

  private async destResponsavelGerencia(kind: "gerti" | "rh"): Promise<Destinatario[]> {
    const g = await this.findGerenciaByKind(kind);
    const dests: Destinatario[] = [];
    const seen = new Set<string>();

    const push = (d: Destinatario | null | undefined) => {
      if (!d) return;
      const key = d.externalId ?? d.emailReal ?? d.email ?? "";
      if (!key || seen.has(key)) return;
      seen.add(key);
      dests.push(d);
    };

    if (g) {
      const ids = await this.resolveAprovadoresUserIds(g.id);
      for (const id of ids) {
        push(await this.userToDest(id));
      }
    }

    /* Fallback: gestores isManager da gerência / seção. */
    if (dests.length === 0) {
      const whereOr: Array<Record<string, unknown>> = [];
      if (g) whereOr.push({ gerenciaId: g.id });
      if (kind === "gerti") {
        whereOr.push({ section: { equals: "gerti", mode: "insensitive" } });
      }
      if (whereOr.length > 0) {
        const funcs = await this.prisma.funcionario.findMany({
          where: { ativo: true, isManager: true, OR: whereOr },
          select: {
            matricula: true,
            user: { select: { externalId: true, email: true, emailReal: true } }
          }
        });
        for (const f of funcs) {
          if (f.user) {
            push(
              this.enriquecerEmailDest({
                ...f.user,
                funcionario: { matricula: f.matricula }
              })
            );
          }
        }
      }
    }

    /* RH: se ainda vazio, notifica usuários da gerência RH (mesmo padrão de outras notifs). */
    if (kind === "rh" && dests.length === 0) {
      const rh = await this.notificacao.getUsuariosRh();
      for (const d of rh) push(d);
    }

    if (dests.length === 0) {
      // log via silent — dispararEvento já loga lista vazia; reforço no caller
    }

    return dests;
  }

  private isEnvSuperAdmin(
    user: {
      email: string;
      emailReal?: string | null;
      funcionario?: { matricula?: string | null } | null;
    },
    usernameHint?: string
  ): boolean {
    return isSuperAdminIdentity(
      SUPER_ADMINS_ENV,
      usernameHint,
      user.email,
      user.emailReal,
      user.funcionario?.matricula
    );
  }

  private assertMesReferencia(mes: string): void {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
      throw new BadRequestException("Mês de referência inválido. Use o formato YYYY-MM.");
    }
  }

  private primeiroDiaMes(mesReferencia: string): Date {
    return new Date(`${mesReferencia}-01T00:00:00.000Z`);
  }

  /* ─── Super Admin ─── */

  async listarSuperAdmins() {
    const concessoes = await this.prisma.superAdminConcessao.findMany({
      where: { ativo: true },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            emailReal: true,
            externalId: true,
            funcionario: {
              select: {
                matricula: true,
                section: true,
                gerencia: { select: { nome: true, sigla: true } }
              }
            }
          }
        },
        concedidoPor: { select: { id: true, name: true, email: true } }
      },
      orderBy: { createdAt: "desc" }
    });

    const nativos: Array<{
      fonte: "env";
      username: string;
      userId: string | null;
      name: string | null;
      email: string | null;
    }> = [];

    for (const username of SUPER_ADMINS_ENV) {
      const user = await this.prisma.user.findFirst({
        where: {
          OR: [
            { email: { startsWith: `${username}@`, mode: "insensitive" } },
            { emailReal: { startsWith: `${username}@`, mode: "insensitive" } },
            { funcionario: { matricula: { equals: username, mode: "insensitive" } } }
          ]
        },
        select: { id: true, name: true, email: true, emailReal: true }
      });
      nativos.push({
        fonte: "env",
        username,
        userId: user?.id ?? null,
        name: user?.name ?? null,
        email: user?.emailReal ?? user?.email ?? null
      });
    }

    return {
      nativos,
      concedidos: concessoes.map((c) => ({
        fonte: "db" as const,
        id: c.id,
        userId: c.userId,
        name: c.user.name,
        email: c.user.emailReal ?? c.user.email,
        gerencia: c.user.funcionario?.gerencia?.nome ?? c.user.funcionario?.section ?? null,
        concedidoPor: c.concedidoPor.name,
        createdAt: c.createdAt
      }))
    };
  }

  async listarCandidatosGerti() {
    const funcs = await this.prisma.funcionario.findMany({
      where: { ativo: true },
      select: {
        id: true,
        matricula: true,
        cargo: true,
        section: true,
        userId: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            emailReal: true,
            superAdminConcessao: { select: { id: true, ativo: true } }
          }
        },
        gerencia: { select: { nome: true, sigla: true } }
      },
      orderBy: { user: { name: "asc" } }
    });

    return funcs
      .filter((f) => {
        const gerti =
          (f.gerencia && isGerenciaGerti(f.gerencia)) ||
          (f.section ? isGerenciaGertiSlug(f.section) : false);
        if (!gerti || !f.user) return false;
        if (f.user.superAdminConcessao?.ativo) return false;
        if (this.isEnvSuperAdmin(f.user, f.matricula ?? undefined)) return false;
        return true;
      })
      .map((f) => ({
        userId: f.user!.id,
        funcionarioId: f.id,
        name: f.user!.name,
        email: f.user!.emailReal ?? f.user!.email,
        matricula: f.matricula,
        cargo: f.cargo,
        gerencia: f.gerencia?.nome ?? f.section
      }));
  }

  async concederSuperAdmin(atorUserId: string, targetUserId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: {
        id: true,
        name: true,
        email: true,
        emailReal: true,
        externalId: true,
        funcionario: {
          select: {
            matricula: true,
            section: true,
            ativo: true,
            gerencia: { select: { nome: true, sigla: true } }
          }
        },
        superAdminConcessao: true
      }
    });
    if (!target) throw new NotFoundException("Usuário não encontrado.");
    if (!target.funcionario?.ativo) {
      throw new BadRequestException("Funcionário inativo não pode receber Super Admin.");
    }

    const gerti =
      (target.funcionario.gerencia && isGerenciaGerti(target.funcionario.gerencia)) ||
      (target.funcionario.section ? isGerenciaGertiSlug(target.funcionario.section) : false);
    if (!gerti) {
      throw new BadRequestException(
        "Somente usuários da GERTI podem receber permissão de Super Administrador."
      );
    }

    if (this.isEnvSuperAdmin(target, target.funcionario.matricula ?? undefined)) {
      throw new BadRequestException("Este usuário já é Super Admin nativo (env).");
    }

    if (target.superAdminConcessao?.ativo) {
      throw new BadRequestException("Este usuário já possui concessão ativa de Super Admin.");
    }

    const concessao = target.superAdminConcessao
      ? await this.prisma.superAdminConcessao.update({
          where: { id: target.superAdminConcessao.id },
          data: {
            ativo: true,
            concedidoPorUserId: atorUserId,
            revogadoAt: null,
            revogadoPorUserId: null
          }
        })
      : await this.prisma.superAdminConcessao.create({
          data: {
            userId: targetUserId,
            concedidoPorUserId: atorUserId,
            ativo: true
          }
        });

    const dests = [
      ...(await this.destResponsavelGerencia("gerti")),
      ...(await this.destResponsavelGerencia("rh")),
      this.enriquecerEmailDest({
        externalId: target.externalId,
        email: target.email,
        emailReal: target.emailReal,
        funcionario: target.funcionario
      })
    ];

    await this.notificacao.garantirEventosCriticos();

    await this.notificacao.dispararEvento(
      "SUPER_ADMIN_CONCEDIDO",
      "Super Administrador concedido",
      `${target.name} (${target.emailReal ?? target.email}) recebeu permissão de Super Administrador do sistema de ponto.`,
      dests
    );

    return concessao;
  }

  async revogarSuperAdmin(atorUserId: string, targetUserId: string) {
    const concessao = await this.prisma.superAdminConcessao.findUnique({
      where: { userId: targetUserId },
      include: {
        user: {
          select: {
            name: true,
            email: true,
            emailReal: true,
            externalId: true,
            funcionario: { select: { matricula: true } }
          }
        }
      }
    });
    if (!concessao || !concessao.ativo) {
      throw new NotFoundException("Concessão ativa não encontrada.");
    }
    if (this.isEnvSuperAdmin(concessao.user, concessao.user.funcionario?.matricula ?? undefined)) {
      throw new BadRequestException("Não é possível revogar Super Admin nativo (env).");
    }

    const updated = await this.prisma.superAdminConcessao.update({
      where: { id: concessao.id },
      data: {
        ativo: false,
        revogadoAt: new Date(),
        revogadoPorUserId: atorUserId
      }
    });

    const dests = [
      ...(await this.destResponsavelGerencia("gerti")),
      ...(await this.destResponsavelGerencia("rh")),
      this.enriquecerEmailDest(concessao.user)
    ];

    await this.notificacao.garantirEventosCriticos();

    await this.notificacao.dispararEvento(
      "SUPER_ADMIN_REVOGADO",
      "Super Administrador revogado",
      `A permissão de Super Administrador de ${concessao.user.name} foi revogada.`,
      dests
    );

    return updated;
  }

  /* ─── Start do sistema ─── */

  async getStartStatus() {
    const dataInicioProducao = await this.getDataInicioProducao();
    const pendente = await this.prisma.sistemaStartSolicitacao.findFirst({
      where: { status: { in: ["AGUARDANDO_GERTI", "AGUARDANDO_RH"] } },
      orderBy: { createdAt: "desc" },
      include: {
        solicitadoPor: { select: { id: true, name: true, email: true } }
      }
    });
    const historico = await this.prisma.sistemaStartSolicitacao.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        solicitadoPor: { select: { id: true, name: true, email: true } }
      }
    });
    /* Data em que cada Start aprovado vale (pelo marco gravado) e a situação dele hoje. */
    const hoje = hojeBrasiliaISO();
    const marcos = await this.prisma.bancoHorasMarco.findMany({
      where: { id: { in: historico.map((h) => h.marcoId).filter((x): x is string => !!x) } }
    });
    const dataDoMarco = new Map(
      marcos.map((m) => [
        m.id,
        `${m.ano}-${String(m.mes).padStart(2, "0")}-${String(m.dia).padStart(2, "0")}`
      ])
    );
    const historicoComData = historico.map((h) => {
      const dataGoLive = (h.marcoId && dataDoMarco.get(h.marcoId)) || `${h.mesReferencia}-01`;
      const situacao =
        h.status !== "EXECUTADO"
          ? null
          : dataGoLive !== dataInicioProducao
            ? "SUBSTITUIDO"
            : dataGoLive > hoje
              ? "AGENDADO"
              : "VIGENTE";
      return { ...h, dataGoLive, situacao };
    });
    return {
      dataInicioProducao,
      emProducao: !!dataInicioProducao && dataInicioProducao <= hojeBrasiliaISO(),
      agendado: !!dataInicioProducao && dataInicioProducao > hojeBrasiliaISO(),
      faixaMes: faixaMesStart(hojeBrasiliaISO()),
      pendente,
      historico: historicoComData
    };
  }

  /**
   * Acompanhamento do fluxo do Start para o Super Admin (só leitura): em que etapa está, quem pode
   * decidir cada etapa e quem já decidiu. O Super Admin não aprova; só os chefes.
   */
  async getAcompanhamentoStart() {
    const status = await this.getStartStatus();
    const nomes = async (ids: Iterable<string>) => {
      const lista = [...new Set(ids)];
      if (!lista.length) return [];
      const us = await this.prisma.user.findMany({
        where: { id: { in: lista } },
        select: { name: true }
      });
      return us.map((u) => u.name);
    };
    const [gerti, rh] = await Promise.all([
      this.findGerenciaByKind("gerti"),
      this.findGerenciaByKind("rh")
    ]);
    const aprovadores = {
      gerti: gerti ? await nomes(await this.resolveAprovadoresUserIds(gerti.id)) : [],
      rh: rh ? await nomes(await this.resolveAprovadoresUserIds(rh.id)) : []
    };
    const ids = status.historico.flatMap((h) =>
      [h.aprovadoGertiPorUserId, h.aprovadoRhPorUserId, h.rejeitadoPorUserId].filter(
        (x): x is string => !!x
      )
    );
    const us = ids.length
      ? await this.prisma.user.findMany({
          where: { id: { in: [...new Set(ids)] } },
          select: { id: true, name: true }
        })
      : [];
    const nome = new Map(us.map((u) => [u.id, u.name]));
    const historico = status.historico.slice(0, 5).map((h) => ({
      id: h.id,
      mesReferencia: h.mesReferencia,
      status: h.status,
      situacao: h.situacao,
      dataGoLive: h.dataGoLive,
      solicitadoPor: h.solicitadoPor.name,
      solicitadoEm: h.createdAt,
      observacaoSolicitante: h.observacaoSolicitante,
      gerti: h.aprovadoGertiEm
        ? { nome: nome.get(h.aprovadoGertiPorUserId ?? "") ?? "—", em: h.aprovadoGertiEm }
        : null,
      rh: h.aprovadoRhEm
        ? { nome: nome.get(h.aprovadoRhPorUserId ?? "") ?? "—", em: h.aprovadoRhEm }
        : null,
      rejeicao: h.rejeitadoEm
        ? {
            nome: nome.get(h.rejeitadoPorUserId ?? "") ?? "—",
            em: h.rejeitadoEm,
            observacao: h.observacaoRejeicao
          }
        : null
    }));
    return {
      dataInicioProducao: status.dataInicioProducao,
      emProducao: status.emProducao,
      agendado: status.agendado,
      aprovadores,
      historico
    };
  }

  async getPendenciasAprovacao(userId: string) {
    const gerti = await this.findGerenciaByKind("gerti");
    const rh = await this.findGerenciaByKind("rh");
    const podeGerti = gerti ? (await this.resolveAprovadoresUserIds(gerti.id)).has(userId) : false;
    const podeRh = rh ? (await this.resolveAprovadoresUserIds(rh.id)).has(userId) : false;

    const itens = [];
    if (podeGerti) {
      const s = await this.prisma.sistemaStartSolicitacao.findFirst({
        where: { status: "AGUARDANDO_GERTI" },
        include: { solicitadoPor: { select: { id: true, name: true, email: true } } }
      });
      if (s) itens.push({ ...s, etapa: "GERTI" as const });
    }
    if (podeRh) {
      const s = await this.prisma.sistemaStartSolicitacao.findFirst({
        where: { status: "AGUARDANDO_RH" },
        include: { solicitadoPor: { select: { id: true, name: true, email: true } } }
      });
      if (s) itens.push({ ...s, etapa: "RH" as const });
    }
    return itens;
  }

  /**
   * O que o Start mudaria, em números (só leitura): serve para conferir antes de solicitar e de
   * aprovar. Não calcula saldos: eles são refeitos a cada consulta a partir do novo marco.
   */
  async impactoStart(mesReferencia: string) {
    this.assertMesReferencia(mesReferencia);
    const erroMes = erroMesStart(mesReferencia, hojeBrasiliaISO());
    const goLive = `${mesReferencia}-01`;
    const limite = intervaloDiaBrasilia(goLive).inicio;
    const [ano, mes] = mesReferencia.split("-").map(Number);
    const anterior = { OR: [{ ano: { lt: ano } }, { ano, mes: { lt: mes } }] };
    const [
      atual,
      marco,
      ativos,
      batidas,
      primeira,
      folhas,
      solicitacoes,
      ferias,
      totalSol,
      cadastros
    ] = await Promise.all([
      this.getDataInicioProducao(),
      this.prisma.bancoHorasMarco.findUnique({ where: { chave: chaveMarcoUnico(ano, mes, 1) } }),
      this.prisma.funcionario.count({ where: { ativo: true } }),
      this.prisma.registroPonto.count({ where: { dataHora: { lt: limite } } }),
      this.prisma.registroPonto.aggregate({ _min: { dataHora: true } }),
      this.prisma.assinaturaQuadro.count({
        where: {
          status: { in: ["PENDENTE_FUNCIONARIO", "PENDENTE_GESTOR"] },
          periodo: anterior
        }
      }),
      this.prisma.solicitacao.count({
        where: {
          status: {
            in: [
              "PENDENTE",
              "AGUARDANDO_RH",
              "AGUARDANDO_DOCUMENTO_FUNCIONARIO",
              "AGUARDANDO_GESTOR_RH"
            ]
          },
          dataReferencia: { lt: limite }
        }
      }),
      this.prisma.solicitacao.count({ where: { tipo: "FERIAS" } }),
      this.prisma.solicitacao.count(),
      this.prisma.funcionario.count()
    ]);
    return {
      mesReferencia,
      erroMes,
      dataGoLive: goLive,
      goLiveAtual: atual,
      novoGoLive: !!atual,
      marcoJaExiste: !!marco,
      funcionariosAtivos: ativos,
      batidasAnteriores: batidas,
      primeiraBatida: primeira._min.dataHora ? dataCivilISO(primeira._min.dataHora) : null,
      folhasPendentesAnteriores: folhas,
      solicitacoesEmAndamentoAnteriores: solicitacoes,
      /* O que PERMANECE: o Start não apaga nem oculta nada disto. */
      permanece: {
        solicitacoesFerias: ferias,
        solicitacoes: totalSol,
        cadastrosDeFuncionarios: cadastros
      }
    };
  }

  /** Cancela a própria solicitação enquanto ninguém a decidiu. */
  async cancelarStart(atorUserId: string, id: string) {
    const sol = await this.prisma.sistemaStartSolicitacao.findUnique({
      where: { id },
      include: { solicitadoPor: { select: { name: true } } }
    });
    if (!sol) throw new NotFoundException("Solicitação não encontrada.");
    if (sol.solicitadoPorUserId !== atorUserId) {
      throw new ForbiddenException("Só quem solicitou o Start pode cancelá-lo.");
    }
    if (sol.status !== "AGUARDANDO_GERTI" && sol.status !== "AGUARDANDO_RH") {
      throw new BadRequestException("Solicitação não está pendente.");
    }
    const atualizada = await this.prisma.sistemaStartSolicitacao.update({
      where: { id },
      data: { status: "CANCELADA", rejeitadoPorUserId: atorUserId, rejeitadoEm: new Date() }
    });
    await this.notificacao.garantirEventosCriticos();
    await this.notificacao.dispararEvento(
      "SISTEMA_START_REJEITADO",
      "Start do sistema cancelado",
      `${sol.solicitadoPor.name} cancelou a solicitação de Start para ${sol.mesReferencia}.`,
      [
        ...(await this.destResponsavelGerencia("gerti")),
        ...(await this.destResponsavelGerencia("rh"))
      ]
    );
    return atualizada;
  }

  async solicitarStart(atorUserId: string, mesReferencia: string, observacao?: string) {
    this.assertMesReferencia(mesReferencia);
    const erroMes = erroMesStart(mesReferencia, hojeBrasiliaISO());
    if (erroMes) throw new BadRequestException(erroMes);
    /* Sistema já em produção: novo go-live só com justificativa (fica no histórico). */
    const goLiveAtual = await this.getDataInicioProducao();
    if (goLiveAtual && (observacao ?? "").trim().length < 10) {
      throw new BadRequestException(
        `Já há um go-live definido (${goLiveAtual.split("-").reverse().join("/")}). Para trocá-lo, informe a justificativa (mínimo de 10 caracteres).`
      );
    }

    const pendente = await this.prisma.sistemaStartSolicitacao.findFirst({
      where: { status: { in: ["AGUARDANDO_GERTI", "AGUARDANDO_RH"] } }
    });
    if (pendente) {
      throw new BadRequestException(
        "Já existe uma solicitação de Start em andamento. Aguarde a conclusão ou rejeição."
      );
    }

    const gerti = await this.findGerenciaByKind("gerti");
    if (!gerti || !(await this.resolveAprovadoresUserIds(gerti.id)).size) {
      throw new BadRequestException(
        "Não há chefe cadastrado no departamento de TI (GERTI) para aprovar o Start."
      );
    }

    const sol = await this.prisma.sistemaStartSolicitacao.create({
      data: {
        mesReferencia,
        status: "AGUARDANDO_GERTI",
        solicitadoPorUserId: atorUserId,
        observacaoSolicitante: observacao?.trim() || null
      },
      include: { solicitadoPor: { select: { name: true, email: true } } }
    });
    const novo = goLiveAtual
      ? ` ATENÇÃO: troca o go-live já definido (${goLiveAtual.split("-").reverse().join("/")}). Justificativa: ${(observacao ?? "").trim()}.`
      : "";

    await this.notificacao.garantirEventosCriticos();

    await this.notificacao.dispararEvento(
      "SISTEMA_START_SOLICITADO",
      "Start do sistema — aguardando aprovação GERTI",
      `Foi solicitada a inicialização de produção do ponto eletrônico a partir de ${mesReferencia}. ` +
        `Solicitante: ${sol.solicitadoPor.name}.${novo} Acesse Aprovações (cartão “Start do Sistema”) para decidir.`,
      await this.destResponsavelGerencia("gerti")
    );

    return sol;
  }

  private exigirConfirmacao(confirmacao?: string) {
    if ((confirmacao ?? "").trim().toUpperCase() !== "CONFIRMAR") {
      throw new BadRequestException("Digite CONFIRMAR para concluir a dupla confirmação.");
    }
  }

  async aprovarGerti(atorUserId: string, id: string, observacao?: string, confirmacao?: string) {
    this.exigirConfirmacao(confirmacao);
    const gerti = await this.findGerenciaByKind("gerti");
    if (!gerti || !(await this.resolveAprovadoresUserIds(gerti.id)).has(atorUserId)) {
      throw new ForbiddenException("Apenas o responsável da GERTI pode aprovar esta etapa.");
    }

    const sol = await this.prisma.sistemaStartSolicitacao.findUnique({ where: { id } });
    if (!sol) throw new NotFoundException("Solicitação não encontrada.");
    if (sol.status !== "AGUARDANDO_GERTI") {
      throw new BadRequestException("Solicitação não está aguardando aprovação da GERTI.");
    }
    if (sol.solicitadoPorUserId === atorUserId) {
      throw new ForbiddenException(
        "Você solicitou este Start e não pode aprová-lo: outra pessoa da GERTI (ou o substituto ativo) deve decidir."
      );
    }

    const rh = await this.findGerenciaByKind("rh");
    if (!rh || !(await this.resolveAprovadoresUserIds(rh.id)).size) {
      throw new BadRequestException("Não há chefe cadastrado no RH para a segunda aprovação.");
    }

    const updated = await this.prisma.sistemaStartSolicitacao.update({
      where: { id },
      data: {
        status: "AGUARDANDO_RH",
        aprovadoGertiPorUserId: atorUserId,
        aprovadoGertiEm: new Date(),
        observacaoGerti: observacao?.trim() || null
      },
      include: {
        solicitadoPor: { select: { name: true, email: true, externalId: true, emailReal: true } }
      }
    });

    await this.notificacao.garantirEventosCriticos();

    await this.notificacao.dispararEvento(
      "SISTEMA_START_AGUARDANDO_RH",
      "Start do sistema — aguardando aprovação do RH",
      `A GERTI aprovou o Start para ${updated.mesReferencia}. Aguardando aprovação do responsável de RH.`,
      await this.destResponsavelGerencia("rh")
    );

    return updated;
  }

  async aprovarRh(atorUserId: string, id: string, observacao?: string, confirmacao?: string) {
    this.exigirConfirmacao(confirmacao);
    const rh = await this.findGerenciaByKind("rh");
    if (!rh || !(await this.resolveAprovadoresUserIds(rh.id)).has(atorUserId)) {
      throw new ForbiddenException("Apenas o responsável de RH pode aprovar esta etapa.");
    }

    const sol = await this.prisma.sistemaStartSolicitacao.findUnique({
      where: { id },
      include: {
        solicitadoPor: {
          select: { name: true, email: true, emailReal: true, externalId: true }
        }
      }
    });
    if (!sol) throw new NotFoundException("Solicitação não encontrada.");
    if (sol.status !== "AGUARDANDO_RH") {
      throw new BadRequestException("Solicitação não está aguardando aprovação do RH.");
    }
    if (sol.solicitadoPorUserId === atorUserId || sol.aprovadoGertiPorUserId === atorUserId) {
      throw new ForbiddenException(
        "Quem solicitou ou aprovou a etapa da GERTI não pode aprovar a etapa do RH: a decisão é de outra pessoa."
      );
    }

    return this.executarStart(sol, atorUserId, observacao);
  }

  private async executarStart(
    sol: {
      id: string;
      mesReferencia: string;
      solicitadoPor: Destinatario & { name?: string };
    },
    aprovadorRhUserId: string,
    observacao?: string
  ) {
    /* Marco no 1º dia do mês: o ciclo novo começa nessa data (horas do dia entram no ciclo). */
    const diaMarco = `${sol.mesReferencia}-01`;
    const dataInicio = this.primeiroDiaMes(sol.mesReferencia);
    const descricao = `Start do sistema — go-live ${sol.mesReferencia}`;
    const [anoM, mesM, diaM] = diaMarco.split("-").map(Number);
    const chave = chaveMarcoUnico(anoM, mesM, diaM);

    const anterior = await this.getDataInicioProducao();
    const hoje = hojeBrasiliaISO();
    const agendado = diaMarco > hoje;

    const result = await this.prisma.$transaction(async (tx) => {
      /* Troca de go-live: sai o marco do Start anterior se ele ainda não valeu ou se foi de TESTE
         (o teste não pode continuar zerando o banco depois do go-live real). */
      if (anterior && anterior !== diaMarco) {
        const [a, m, d] = anterior.split("-").map(Number);
        await tx.bancoHorasMarco.deleteMany({
          where: {
            chave: chaveMarcoUnico(a, m, d),
            descricao: { startsWith: "Start do sistema" },
            ...(anterior > hoje ? {} : { descricao: { contains: "TESTE" } })
          }
        });
      }
      const existente = await tx.bancoHorasMarco.findUnique({
        where: { chave }
      });
      const marco =
        existente ??
        (await tx.bancoHorasMarco.create({
          data: {
            dia: diaM,
            mes: mesM,
            ano: anoM,
            chave,
            descricao
          }
        }));

      await tx.configuracaoSistema.upsert({
        where: { id: "singleton" },
        create: {
          id: "singleton",
          dataInicioProducao: dataInicio
        },
        update: { dataInicioProducao: dataInicio }
      });

      return tx.sistemaStartSolicitacao.update({
        where: { id: sol.id },
        data: {
          status: "EXECUTADO",
          aprovadoRhPorUserId: aprovadorRhUserId,
          aprovadoRhEm: new Date(),
          observacaoRh: observacao?.trim() || null,
          executadoEm: new Date(),
          marcoId: marco.id
        }
      });
    });

    const dests = [
      ...(await this.destResponsavelGerencia("gerti")),
      ...(await this.destResponsavelGerencia("rh")),
      {
        externalId: sol.solicitadoPor.externalId,
        email: sol.solicitadoPor.email,
        emailReal: sol.solicitadoPor.emailReal
      }
    ];

    await this.notificacao.garantirEventosCriticos();

    await this.notificacao.dispararEvento(
      "SISTEMA_START_APROVADO",
      agendado ? "Start do sistema agendado" : "Start do sistema executado",
      (agendado
        ? `O Start foi agendado: o sistema entra em produção em ${diaMarco.split("-").reverse().join("/")}. Até lá nada muda. Nessa data, `
        : `O sistema de ponto entrou em produção em ${diaMarco.split("-").reverse().join("/")}. A partir dela, `) +
        "o banco de horas recomeça (os saldos anteriores deixam de contar) e os meses anteriores ficam restritos a Super Administradores e ao RH. " +
        "Nada é apagado: férias, solicitações e cadastros permanecem.",
      dests
    );

    return result;
  }

  async rejeitar(atorUserId: string, id: string, observacao?: string) {
    const sol = await this.prisma.sistemaStartSolicitacao.findUnique({
      where: { id },
      include: {
        solicitadoPor: {
          select: { name: true, email: true, emailReal: true, externalId: true }
        }
      }
    });
    if (!sol) throw new NotFoundException("Solicitação não encontrada.");
    if (sol.status !== "AGUARDANDO_GERTI" && sol.status !== "AGUARDANDO_RH") {
      throw new BadRequestException("Solicitação não está pendente de aprovação.");
    }

    if (sol.status === "AGUARDANDO_GERTI") {
      const gerti = await this.findGerenciaByKind("gerti");
      if (!gerti || !(await this.resolveAprovadoresUserIds(gerti.id)).has(atorUserId)) {
        throw new ForbiddenException("Apenas o responsável da GERTI pode rejeitar nesta etapa.");
      }
    } else {
      const rh = await this.findGerenciaByKind("rh");
      if (!rh || !(await this.resolveAprovadoresUserIds(rh.id)).has(atorUserId)) {
        throw new ForbiddenException("Apenas o responsável de RH pode rejeitar nesta etapa.");
      }
    }

    const status = sol.status === "AGUARDANDO_GERTI" ? "REJEITADA_GERTI" : "REJEITADA_RH";
    const updated = await this.prisma.sistemaStartSolicitacao.update({
      where: { id },
      data: {
        status,
        rejeitadoPorUserId: atorUserId,
        rejeitadoEm: new Date(),
        observacaoRejeicao: observacao?.trim() || null
      }
    });

    await this.notificacao.garantirEventosCriticos();

    await this.notificacao.dispararEvento(
      "SISTEMA_START_REJEITADO",
      "Start do sistema rejeitado",
      `A solicitação de Start para ${sol.mesReferencia} foi rejeitada` +
        (observacao?.trim() ? `: ${observacao.trim()}` : "."),
      [
        {
          externalId: sol.solicitadoPor.externalId,
          email: sol.solicitadoPor.email,
          emailReal: sol.solicitadoPor.emailReal
        },
        ...(await this.destResponsavelGerencia("gerti")),
        ...(await this.destResponsavelGerencia("rh"))
      ]
    );

    return updated;
  }
}
