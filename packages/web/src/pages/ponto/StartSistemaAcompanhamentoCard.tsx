import React, { useEffect, useState } from "react";
import { api } from "../../hooks/useApi";
import { useAuth } from "../../auth/AuthContext";

interface Decisao {
  nome: string;
  em: string;
}
interface ItemStart {
  id: string;
  mesReferencia: string;
  status: string;
  situacao: "AGENDADO" | "VIGENTE" | "SUBSTITUIDO" | null;
  dataGoLive: string;
  solicitadoPor: string;
  solicitadoEm: string;
  observacaoSolicitante: string | null;
  gerti: Decisao | null;
  rh: Decisao | null;
  rejeicao: (Decisao & { observacao: string | null }) | null;
}
interface Acompanhamento {
  dataInicioProducao: string | null;
  emProducao: boolean;
  agendado: boolean;
  aprovadores: { gerti: string[]; rh: string[] };
  historico: ItemStart[];
}

const dataBr = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });

const SITUACAO: Record<string, string> = {
  AGUARDANDO_GERTI: "Aguardando o chefe da GERTI",
  AGUARDANDO_RH: "Aguardando o Chefe do RH",
  REJEITADA_GERTI: "Rejeitado pela GERTI",
  REJEITADA_RH: "Rejeitado pelo RH",
  CANCELADA: "Cancelado pelo solicitante"
};

function Etapa({
  titulo,
  feita,
  atual,
  texto
}: {
  titulo: string;
  feita: boolean;
  atual: boolean;
  texto: string;
}) {
  const cor = feita ? "#065f46" : atual ? "#8a6a00" : "var(--ink-400)";
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5 }}>
      <span
        aria-hidden
        style={{
          width: 10,
          height: 10,
          borderRadius: "50%",
          marginTop: 4,
          flexShrink: 0,
          background: feita ? cor : "transparent",
          border: `2px solid ${cor}`
        }}
      />
      <div>
        <strong style={{ color: cor }}>{titulo}</strong>
        <div style={{ color: "var(--ink-600)" }}>{texto}</div>
      </div>
    </div>
  );
}

/**
 * Acompanhamento do Start do sistema para o Super Admin, em Aprovações: mostra as etapas e quem
 * decide cada uma. Só leitura: quem aprova são os chefes da GERTI e do RH.
 */
export function StartSistemaAcompanhamentoCard() {
  const { user } = useAuth();
  const [dados, setDados] = useState<Acompanhamento | null>(null);

  useEffect(() => {
    if (!user?.isSuperAdmin) return;
    api
      .get<Acompanhamento>("/sistema/start/acompanhamento")
      .then(setDados)
      .catch(() => setDados(null));
  }, [user?.isSuperAdmin]);

  if (!user?.isSuperAdmin || !dados || !dados.historico.length) return null;
  /* O pedido em andamento tem prioridade sobre o mais recente (um Start de teste pode ser mais novo). */
  const emAndamento = (h: ItemStart) =>
    h.status === "AGUARDANDO_GERTI" || h.status === "AGUARDANDO_RH";
  const atual = dados.historico.find(emAndamento) ?? dados.historico[0];
  const pendente = emAndamento(atual);

  return (
    <div
      style={{
        border: "1px solid rgba(37,99,235,0.25)",
        background: "rgba(37,99,235,0.04)",
        borderRadius: "var(--radius-lg)",
        padding: 16,
        marginBottom: 16
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 15 }}>Start do Sistema — acompanhamento</strong>
        <span style={{ fontSize: 11.5, color: "#1e40af", fontWeight: 600 }}>
          Somente consulta: quem decide são os chefes da GERTI e do RH
        </span>
      </div>
      <p style={{ fontSize: 12.5, color: "var(--ink-600)", margin: "6px 0 12px" }}>
        {dados.agendado && dados.dataInicioProducao
          ? `Start agendado para ${dataBr(dados.dataInicioProducao)}. `
          : dados.emProducao && dados.dataInicioProducao
            ? `Sistema em produção desde ${dataBr(dados.dataInicioProducao)}. `
            : "Sistema em fase de teste. "}
        {pendente
          ? `Pedido em andamento: go-live em ${dataBr(atual.dataGoLive)} — ${SITUACAO[atual.status]}.`
          : ""}
      </p>

      {pendente && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
          <Etapa
            titulo="1. Solicitação"
            feita
            atual={false}
            texto={`${atual.solicitadoPor} em ${dataHora(atual.solicitadoEm)}${atual.observacaoSolicitante ? ` — “${atual.observacaoSolicitante}”` : ""}`}
          />
          <Etapa
            titulo="2. Chefe da GERTI"
            feita={!!atual.gerti}
            atual={atual.status === "AGUARDANDO_GERTI"}
            texto={
              atual.gerti
                ? `Aprovado por ${atual.gerti.nome} em ${dataHora(atual.gerti.em)}`
                : `Aguardando: ${dados.aprovadores.gerti.join(", ") || "nenhum chefe cadastrado"}`
            }
          />
          <Etapa
            titulo="3. Chefe do RH (efetiva o Start)"
            feita={!!atual.rh}
            atual={atual.status === "AGUARDANDO_RH"}
            texto={
              atual.rh
                ? `Aprovado por ${atual.rh.nome} em ${dataHora(atual.rh.em)}`
                : `${atual.status === "AGUARDANDO_RH" ? "Aguardando" : "Depois da GERTI"}: ${dados.aprovadores.rh.join(", ") || "nenhum chefe cadastrado"}`
            }
          />
        </div>
      )}

      <details>
        <summary style={{ fontSize: 12.5, cursor: "pointer", color: "var(--burgundy-600)" }}>
          Histórico ({dados.historico.length})
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
          {dados.historico.map((h) => (
            <div key={h.id} style={{ fontSize: 12, color: "var(--ink-700)" }}>
              <strong>
                {h.situacao === "AGENDADO"
                  ? `Agendado para ${dataBr(h.dataGoLive)}`
                  : h.situacao === "VIGENTE"
                    ? `Em produção desde ${dataBr(h.dataGoLive)}`
                    : h.situacao === "SUBSTITUIDO"
                      ? `Go-live ${dataBr(h.dataGoLive)} — substituído`
                      : `Go-live ${dataBr(h.dataGoLive)} — ${SITUACAO[h.status] ?? h.status}`}
              </strong>
              {" · "}solicitado por {h.solicitadoPor} em {dataHora(h.solicitadoEm)}
              {h.gerti ? ` · GERTI: ${h.gerti.nome}` : ""}
              {h.rh ? ` · RH: ${h.rh.nome}` : ""}
              {h.rejeicao
                ? ` · ${h.rejeicao.nome} em ${dataHora(h.rejeicao.em)}${h.rejeicao.observacao ? `: “${h.rejeicao.observacao}”` : ""}`
                : ""}
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
