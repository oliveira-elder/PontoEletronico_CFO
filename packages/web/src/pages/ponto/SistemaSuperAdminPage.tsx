import React, { useCallback, useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { api } from "../../hooks/useApi";
import {
  CrownIcon,
  PlayIcon,
  AlertCircleIcon,
  CheckCircleIcon,
  SsoIcon,
  KeyIcon
} from "../../components/icons";
import { GestaoUsuariosPage } from "./GestaoUsuariosPage";
import { RepEscopoTab } from "../../components/sistema/RepEscopoTab";
import { AltaAdministracaoTab } from "../../components/sistema/AltaAdministracaoTab";

/* ── Types ── */

interface SuperAdminNativo {
  fonte: "env";
  username: string;
  userId: string | null;
  name: string | null;
  email: string | null;
}

interface SuperAdminConcedido {
  fonte: "db";
  id: string;
  userId: string;
  name: string;
  email: string;
  gerencia: string | null;
  concedidoPor: string;
  createdAt: string;
}

interface CandidatoGerti {
  userId: string;
  name: string;
  email: string;
  matricula: string | null;
  cargo: string;
  gerencia: string | null;
}

interface StartSolicitacao {
  id: string;
  mesReferencia: string;
  status: string;
  solicitadoPor: { id: string; name: string; email: string };
  observacaoSolicitante: string | null;
  createdAt: string;
  executadoEm: string | null;
  /** Dia em que o Start vale (marco gravado). */
  dataGoLive?: string;
  situacao?: "AGENDADO" | "VIGENTE" | "SUBSTITUIDO" | null;
}

interface ImpactoStart {
  mesReferencia: string;
  erroMes: string | null;
  dataGoLive: string;
  goLiveAtual: string | null;
  novoGoLive: boolean;
  marcoJaExiste: boolean;
  funcionariosAtivos: number;
  batidasAnteriores: number;
  primeiraBatida: string | null;
  folhasPendentesAnteriores: number;
  solicitacoesEmAndamentoAnteriores: number;
  permanece: { solicitacoesFerias: number; solicitacoes: number; cadastrosDeFuncionarios: number };
}

interface StartStatus {
  dataInicioProducao: string | null;
  emProducao?: boolean;
  /** Start aprovado para uma data que ainda não chegou. */
  agendado?: boolean;
  faixaMes?: { min: string; max: string };
  pendente: StartSolicitacao | null;
  historico: StartSolicitacao[];
}

const STATUS_LABEL: Record<string, string> = {
  AGUARDANDO_GERTI: "Aguardando GERTI",
  AGUARDANDO_RH: "Aguardando RH",
  REJEITADA_GERTI: "Rejeitada (GERTI)",
  REJEITADA_RH: "Rejeitada (RH)",
  EXECUTADO: "Executado",
  CANCELADA: "Cancelada"
};

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("pt-BR");
  } catch {
    return iso;
  }
}

const dataBr = (iso: string | null | undefined) =>
  iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";

function mesAtualYYYYMM() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/* ── Page ── */

export function SistemaSuperAdminPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<"sa" | "start" | "usuarios" | "rep" | "alta">(
    params.get("aba") === "usuarios"
      ? "usuarios"
      : params.get("aba") === "start"
        ? "start"
        : params.get("aba") === "rep"
          ? "rep"
          : params.get("aba") === "alta"
            ? "alta"
            : "sa"
  );
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [loading, setLoading] = useState(true);

  const [nativos, setNativos] = useState<SuperAdminNativo[]>([]);
  const [concedidos, setConcedidos] = useState<SuperAdminConcedido[]>([]);
  const [candidatos, setCandidatos] = useState<CandidatoGerti[]>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [busySa, setBusySa] = useState(false);

  const [start, setStart] = useState<StartStatus | null>(null);
  const [mesRef, setMesRef] = useState(mesAtualYYYYMM());
  const [obsStart, setObsStart] = useState("");
  const [busyStart, setBusyStart] = useState(false);
  const [impacto, setImpacto] = useState<ImpactoStart | null>(null);
  const [erroImpacto, setErroImpacto] = useState("");
  const [redefinir, setRedefinir] = useState(false);

  useEffect(() => {
    if (!mesRef) return;
    let ativo = true;
    setErroImpacto("");
    api
      .get<ImpactoStart>(`/sistema/start/impacto?mes=${encodeURIComponent(mesRef)}`)
      .then((r) => ativo && setImpacto(r))
      .catch((e) => {
        if (!ativo) return;
        setImpacto(null);
        setErroImpacto(e instanceof Error ? e.message : "Não foi possível calcular o impacto.");
      });
    return () => {
      ativo = false;
    };
  }, [mesRef]);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro("");
    try {
      const [sa, cand, st] = await Promise.all([
        api.get<{ nativos: SuperAdminNativo[]; concedidos: SuperAdminConcedido[] }>(
          "/sistema/super-admins"
        ),
        api.get<CandidatoGerti[]>("/sistema/candidatos-gerti"),
        api.get<StartStatus>("/sistema/start")
      ]);
      setNativos(sa.nativos);
      setConcedidos(sa.concedidos);
      setCandidatos(cand);
      setStart(st);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  if (!user?.isSuperAdmin) {
    return <Navigate to="/ponto" replace />;
  }

  async function conceder() {
    if (!selectedUserId) return;
    setBusySa(true);
    setErro("");
    setOk("");
    try {
      await api.post("/sistema/super-admins", { userId: selectedUserId });
      setOk("Super Administrador concedido. Chefe GERTI e responsável de RH foram notificados.");
      setSelectedUserId("");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao conceder.");
    } finally {
      setBusySa(false);
    }
  }

  async function revogar(userId: string, name: string) {
    if (!window.confirm(`Revogar Super Admin de ${name}?`)) return;
    setBusySa(true);
    setErro("");
    setOk("");
    try {
      await api.delete(`/sistema/super-admins/${userId}`);
      setOk("Concessão revogada.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao revogar.");
    } finally {
      setBusySa(false);
    }
  }

  async function cancelarStart(id: string) {
    if (!window.confirm("Cancelar esta solicitação de Start?")) return;
    setErro("");
    try {
      await api.post(`/sistema/start/${id}/cancelar`, {});
      setOk("Solicitação de Start cancelada.");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao cancelar.");
    }
  }

  async function solicitarStart() {
    if (!mesRef) return;
    if (
      !window.confirm(
        `Solicitar Start para ${mesRef}?\n\nDepois das aprovações da GERTI e do RH, o banco de horas recomeça em ${mesRef}-01 (os saldos anteriores deixam de contar) e os meses anteriores ficam restritos a Super Administradores e ao RH. Nada é apagado: férias, solicitações e cadastros permanecem.`
      )
    ) {
      return;
    }
    setBusyStart(true);
    setErro("");
    setOk("");
    try {
      await api.post("/sistema/start", {
        mesReferencia: mesRef,
        observacao: obsStart || undefined
      });
      setOk("Solicitação de Start enviada para aprovação do chefe da GERTI.");
      setObsStart("");
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao solicitar Start.");
    } finally {
      setBusyStart(false);
    }
  }

  return (
    <div style={{ maxWidth: "var(--largura-pagina)", margin: "0 auto" }}>
      <h1
        style={{
          fontFamily: "var(--font-display)",
          fontSize: 26,
          fontWeight: 800,
          color: "var(--burgundy-800)",
          marginBottom: 6
        }}
      >
        Configuração de Sistema
      </h1>
      <p style={{ color: "var(--ink-500)", fontSize: 14, marginBottom: 20 }}>
        Super Administradores, usuários e grupos, e Start de produção — acesso exclusivo de Super
        Admin.
      </p>

      <div
        style={{
          display: "flex",
          gap: 4,
          marginBottom: 20,
          borderBottom: "1px solid rgba(122,30,38,0.12)"
        }}
      >
        {(
          [
            { id: "sa" as const, label: "Super Administradores", icon: <CrownIcon size={16} /> },
            { id: "usuarios" as const, label: "Usuários / Grupos", icon: <SsoIcon size={16} /> },
            { id: "start" as const, label: "Start do Sistema", icon: <PlayIcon size={16} /> },
            {
              id: "alta" as const,
              label: "Alta Administração (sem matrícula)",
              icon: <CrownIcon size={16} />
            },
            {
              id: "rep" as const,
              label: "Integridade do código (REP-P)",
              icon: <KeyIcon size={16} />
            }
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 16px",
              border: "none",
              background: "none",
              cursor: "pointer",
              fontWeight: tab === t.id ? 700 : 500,
              color: tab === t.id ? "var(--burgundy-600)" : "var(--ink-500)",
              borderBottom:
                tab === t.id ? "2px solid var(--burgundy-600)" : "2px solid transparent",
              marginBottom: -1,
              fontSize: 13
            }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {erro && (
        <div
          style={{
            background: "#fee2e2",
            color: "#7a1e26",
            border: "1px solid #fca5a5",
            borderRadius: "var(--radius-md)",
            padding: "10px 14px",
            marginBottom: 14,
            fontSize: 13,
            display: "flex",
            gap: 8,
            alignItems: "center"
          }}
        >
          <AlertCircleIcon size={16} />
          {erro}
        </div>
      )}
      {ok && (
        <div
          style={{
            background: "#d1fae5",
            color: "#065f46",
            border: "1px solid #6ee7b7",
            borderRadius: "var(--radius-md)",
            padding: "10px 14px",
            marginBottom: 14,
            fontSize: 13,
            display: "flex",
            gap: 8,
            alignItems: "center"
          }}
        >
          <CheckCircleIcon size={16} />
          {ok}
        </div>
      )}

      {tab === "usuarios" ? (
        <GestaoUsuariosPage embutido />
      ) : tab === "rep" ? (
        <RepEscopoTab />
      ) : tab === "alta" ? (
        <AltaAdministracaoTab />
      ) : loading ? (
        <p style={{ color: "var(--ink-400)" }}>Carregando…</p>
      ) : tab === "sa" ? (
        <section>
          <div
            style={{
              background: "var(--surface-1, #fff)",
              border: "1px solid rgba(122,30,38,0.1)",
              borderRadius: "var(--radius-lg)",
              padding: 20,
              marginBottom: 20
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Conceder permissão</h2>
            <p style={{ fontSize: 13, color: "var(--ink-500)", marginBottom: 14 }}>
              Apenas usuários ativos da GERTI. O chefe da GERTI e o responsável de RH serão
              notificados por e-mail e no sistema.
            </p>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 240,
                  padding: "10px 12px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid rgba(122,30,38,0.2)",
                  fontSize: 13
                }}
              >
                <option value="">Selecione um usuário GERTI…</option>
                {candidatos.map((c) => (
                  <option key={c.userId} value={c.userId}>
                    {c.name} — {c.email}
                    {c.matricula ? ` (${c.matricula})` : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedUserId || busySa}
                onClick={() => void conceder()}
                className="btn-primary"
                style={{
                  padding: "10px 18px",
                  background: "var(--burgundy-700)",
                  color: "#fff",
                  border: "none",
                  borderRadius: "var(--radius-md)",
                  fontWeight: 600,
                  cursor: selectedUserId && !busySa ? "pointer" : "not-allowed",
                  opacity: selectedUserId && !busySa ? 1 : 0.6
                }}
              >
                Conceder Super Admin
              </button>
            </div>
            {candidatos.length === 0 && (
              <p style={{ fontSize: 12, color: "var(--ink-400)", marginTop: 10 }}>
                Nenhum candidato GERTI disponível (já são Super Admin ou não há usuários GERTI
                ativos).
              </p>
            )}
          </div>

          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Nativos (env)</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 24 }}>
            {nativos.map((n) => (
              <div
                key={n.username}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 14px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid rgba(122,30,38,0.1)",
                  background: "rgba(138,106,0,0.04)"
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>
                    {n.name ?? n.username}
                    <span
                      style={{
                        marginLeft: 8,
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#8a6a00",
                        background: "#fef3c7",
                        padding: "2px 8px",
                        borderRadius: 999
                      }}
                    >
                      nativo
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-500)" }}>
                    {n.email ?? n.username}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Concedidos (banco)</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {concedidos.length === 0 && (
              <p style={{ fontSize: 13, color: "var(--ink-400)" }}>Nenhuma concessão ativa.</p>
            )}
            {concedidos.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 14px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid rgba(122,30,38,0.1)"
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
                  <div style={{ fontSize: 12, color: "var(--ink-500)" }}>
                    {c.email}
                    {c.gerencia ? ` · ${c.gerencia}` : ""} · por {c.concedidoPor} em{" "}
                    {fmtDate(c.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busySa}
                  onClick={() => void revogar(c.userId, c.name)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid #fca5a5",
                    background: "#fff",
                    color: "#7a1e26",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  Revogar
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section>
          <div
            style={{
              background: start?.emProducao ? "rgba(6,95,70,0.06)" : "rgba(138,106,0,0.06)",
              border: `1px solid ${start?.emProducao ? "#6ee7b7" : "#fcd34d"}`,
              borderRadius: "var(--radius-lg)",
              padding: 16,
              marginBottom: 20
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
              {start?.agendado
                ? `Start agendado para ${dataBr(start.dataInicioProducao)}`
                : start?.dataInicioProducao
                  ? "Sistema em produção"
                  : "Fase de teste"}
            </div>
            <div style={{ fontSize: 13, color: "var(--ink-600)" }}>
              {start?.agendado
                ? "Até essa data nada muda: o sistema segue como hoje. Nela, o banco de horas recomeça e os meses anteriores ficam restritos a Super Admin e RH. Férias, solicitações e cadastros permanecem."
                : start?.dataInicioProducao
                  ? `Go-live desde ${dataBr(start.dataInicioProducao)}. O banco de horas recomeça nessa data; meses anteriores ficam restritos a Super Admin e RH. Férias, solicitações e cadastros permanecem.`
                  : "Ainda não houve Start. Banco de horas e histórico seguem a partir do primeiro login de cada usuário."}
            </div>
          </div>

          {start?.pendente ? (
            <div
              style={{
                border: "1px solid rgba(122,30,38,0.15)",
                borderRadius: "var(--radius-lg)",
                padding: 20,
                marginBottom: 20
              }}
            >
              <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
                Solicitação em andamento
              </h2>
              <p style={{ fontSize: 13, marginBottom: 4 }}>
                Mês: <strong>{start.pendente.mesReferencia}</strong>
              </p>
              <p style={{ fontSize: 13, marginBottom: 4 }}>
                Status:{" "}
                <strong>{STATUS_LABEL[start.pendente.status] ?? start.pendente.status}</strong>
              </p>
              <p style={{ fontSize: 13, color: "var(--ink-500)" }}>
                Solicitante: {start.pendente.solicitadoPor.name} ·{" "}
                {fmtDate(start.pendente.createdAt)}
              </p>
              {start.pendente.solicitadoPor.id === user?.id && (
                <button
                  type="button"
                  onClick={() => void cancelarStart(start.pendente!.id)}
                  style={{
                    marginTop: 10,
                    padding: "6px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid #fca5a5",
                    background: "#fff",
                    color: "#7a1e26",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  Cancelar minha solicitação
                </button>
              )}
            </div>
          ) : (
            <div
              style={{
                border: "1px solid rgba(122,30,38,0.1)",
                borderRadius: "var(--radius-lg)",
                padding: 20,
                marginBottom: 20
              }}
            >
              <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>
                {start?.dataInicioProducao ? "Trocar o go-live (excepcional)" : "Solicitar Start"}
              </h2>
              <p style={{ fontSize: 13, color: "var(--ink-500)", marginBottom: 14 }}>
                Define o mês de go-live (um mês futuro agenda o Start para o dia 1º dele). Depois da
                aprovação do chefe da GERTI e de outra pessoa responsável pelo RH (dupla
                confirmação), o banco de horas recomeça no 1º dia do mês e os meses anteriores ficam
                restritos a Super Admin e RH. <strong>Nada é apagado:</strong> férias, solicitações,
                cadastros e configurações permanecem.
              </p>
              {start?.dataInicioProducao && !redefinir ? (
                <div style={{ fontSize: 13, color: "var(--ink-600)" }}>
                  Já há um go-live definido: <strong>{dataBr(start.dataInicioProducao)}</strong>.
                  Trocá-lo muda o ponto de partida do banco de horas de todos.{" "}
                  <button
                    type="button"
                    onClick={() => setRedefinir(true)}
                    style={{
                      border: "none",
                      background: "none",
                      color: "var(--burgundy-600)",
                      fontWeight: 600,
                      cursor: "pointer",
                      padding: 0
                    }}
                  >
                    Trocar o go-live
                  </button>
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 360 }}>
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      Mês de referência
                      <input
                        type="month"
                        value={mesRef}
                        min={start?.faixaMes?.min}
                        max={start?.faixaMes?.max}
                        onChange={(e) => setMesRef(e.target.value)}
                        style={{
                          display: "block",
                          width: "100%",
                          marginTop: 4,
                          padding: "10px 12px",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid rgba(122,30,38,0.2)",
                          fontSize: 13
                        }}
                      />
                    </label>
                    {erroImpacto && (
                      <p style={{ fontSize: 12, color: "#7a1e26", margin: 0 }}>{erroImpacto}</p>
                    )}
                    {impacto && (
                      <div
                        style={{
                          fontSize: 12.5,
                          lineHeight: 1.55,
                          padding: "10px 12px",
                          borderRadius: "var(--radius-md)",
                          background: "rgba(122,30,38,0.04)",
                          border: "1px solid rgba(122,30,38,0.12)"
                        }}
                      >
                        <strong>
                          O que muda em {impacto.dataGoLive.split("-").reverse().join("/")}
                        </strong>
                        <ul style={{ margin: "4px 0 6px 16px", padding: 0 }}>
                          <li>
                            O banco de horas dos {impacto.funcionariosAtivos} funcionários ativos
                            recomeça nessa data{impacto.marcoJaExiste ? " (o marco já existe)" : ""}
                            .
                          </li>
                          <li>
                            Meses anteriores ficam restritos a Super Admin e RH (
                            {impacto.batidasAnteriores} batidas
                            {impacto.primeiraBatida
                              ? `, desde ${impacto.primeiraBatida.split("-").reverse().join("/")}`
                              : ""}
                            ).
                          </li>
                          <li>
                            {impacto.folhasPendentesAnteriores} folha(s) e{" "}
                            {impacto.solicitacoesEmAndamentoAnteriores} solicitação(ões) em
                            andamento são de datas anteriores e continuam abertas.
                          </li>
                        </ul>
                        <strong>O que permanece, sem alteração</strong>
                        <div>
                          {impacto.permanece.solicitacoesFerias} solicitações de férias,{" "}
                          {impacto.permanece.solicitacoes} solicitações no total e{" "}
                          {impacto.permanece.cadastrosDeFuncionarios} cadastros de funcionários,
                          além de registros de ponto, assinaturas e configurações.
                        </div>
                      </div>
                    )}
                    <label style={{ fontSize: 12, fontWeight: 600 }}>
                      {start?.dataInicioProducao
                        ? "Justificativa da troca (obrigatória)"
                        : "Observação (opcional)"}
                      <textarea
                        value={obsStart}
                        onChange={(e) => setObsStart(e.target.value)}
                        rows={3}
                        style={{
                          display: "block",
                          width: "100%",
                          marginTop: 4,
                          padding: "10px 12px",
                          borderRadius: "var(--radius-md)",
                          border: "1px solid rgba(122,30,38,0.2)",
                          fontSize: 13,
                          resize: "vertical"
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={
                        busyStart ||
                        !mesRef ||
                        !!impacto?.erroMes ||
                        (!!start?.dataInicioProducao && obsStart.trim().length < 10)
                      }
                      onClick={() => void solicitarStart()}
                      style={{
                        padding: "10px 18px",
                        background: "var(--burgundy-700)",
                        color: "#fff",
                        border: "none",
                        borderRadius: "var(--radius-md)",
                        fontWeight: 600,
                        cursor: busyStart ? "not-allowed" : "pointer",
                        opacity: busyStart ? 0.6 : 1,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 8,
                        width: "fit-content"
                      }}
                    >
                      <PlayIcon size={16} />
                      Solicitar Start
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
            Histórico de solicitações
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(start?.historico ?? []).length === 0 && (
              <p style={{ fontSize: 13, color: "var(--ink-400)" }}>Nenhuma solicitação ainda.</p>
            )}
            {(start?.historico ?? []).map((h) => (
              <div
                key={h.id}
                style={{
                  padding: "12px 14px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid rgba(122,30,38,0.1)",
                  fontSize: 13
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {h.situacao === "AGENDADO"
                    ? `Agendado para ${dataBr(h.dataGoLive)}`
                    : h.situacao === "VIGENTE"
                      ? `Em produção desde ${dataBr(h.dataGoLive)}`
                      : h.situacao === "SUBSTITUIDO"
                        ? `Go-live ${dataBr(h.dataGoLive)} — substituído`
                        : `${h.mesReferencia} — ${STATUS_LABEL[h.status] ?? h.status}`}
                </div>
                <div style={{ color: "var(--ink-500)", fontSize: 12 }}>
                  Solicitado por {h.solicitadoPor.name} em {fmtDate(h.createdAt)}
                  {h.executadoEm ? ` · aprovado em ${fmtDate(h.executadoEm)}` : ""}
                </div>
                {h.observacaoSolicitante && (
                  <div style={{ color: "var(--ink-500)", fontSize: 12, fontStyle: "italic" }}>
                    {h.observacaoSolicitante}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
