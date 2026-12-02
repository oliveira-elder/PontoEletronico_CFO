import React, { useMemo, useState } from "react";
import { api } from "../../hooks/useApi";
import { gerarXlsx, type Celula } from "../../utils/planilhaXlsx";
import { COR_AD13, ROTULO_AD13, type PeriodoComAd13 } from "../../utils/feriasAdiantamento13";

export interface LinhaProgramacao {
  funcionarioId: string;
  solicitacaoId: string;
  ciclo: number | null;
  mes: string;
  /** Período em andamento ou o próximo (null: só restam dias a reagendar). */
  primeiro: { inicio: string; fim: string } | null;
  emAndamento?: boolean;
  demais: Array<{ inicio: string; fim: string }>;
  diasRestantes: number;
  diasAReagendar: number;
  prazoPagamento: string | null;
  prazoLegal: string | null;
  prazoAjustado: boolean;
  numeroDias: number;
  abono: boolean;
  adiantamento13: boolean | null;
  /** Situação do adiantamento do 13º em cada período, em ordem. */
  adiantamento13Periodos?: Array<PeriodoComAd13 & { ordem: number }>;
  emAnalise: boolean;
}

type Pessoa = { nome: string; matricula: string | null };

const CABECALHO = [
  "Nome",
  "Período",
  "Período de dias restante",
  "Data para restante",
  "Data para restante",
  "Prazo para pagamento",
  "Número de dias",
  "Abono?",
  "13º por período"
];

const br = (iso: string) => iso.split("-").reverse().join("/");
const intervalo = (p?: { inicio: string; fim: string } | null) =>
  p ? `${br(p.inicio)} a ${br(p.fim)}` : "*";

/** Os valores de uma linha, na ordem das colunas da planilha. */
function valores(l: LinhaProgramacao, pessoa: Pessoa | undefined): Array<string | number> {
  const nome =
    (pessoa?.nome ?? "—") +
    (pessoa?.matricula ? ` (Mat. ${pessoa.matricula})` : "") +
    (l.emAnalise ? " - em análise" : "");
  const segunda = l.demais[0]
    ? intervalo(l.demais[0])
    : l.diasAReagendar
      ? `${l.diasAReagendar} dias a reagendar`
      : "*";
  const resto = l.demais.slice(1).map((p) => intervalo(p));
  if (l.demais[0] && l.diasAReagendar) resto.push(`${l.diasAReagendar} dias a reagendar`);
  return [
    nome,
    intervalo(l.primeiro) + (l.emAndamento ? "; em andamento" : ""),
    l.diasRestantes,
    segunda,
    resto.join("; ") || "*",
    l.prazoPagamento ? br(l.prazoPagamento) : "*",
    l.numeroDias,
    l.abono ? "Sim" : "Não",
    (l.adiantamento13Periodos ?? [])
      .map((p) => `${p.ordem}º: ${ROTULO_AD13[p.situacao]}`)
      .join("; ") || "—"
  ];
}

function baixar(blob: Blob, nome: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  /* Revogar na mesma hora pode truncar o download em alguns navegadores. */
  window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

function exportar(
  formato: "xlsx" | "csv",
  linhas: LinhaProgramacao[],
  pessoas: Map<string, Pessoa>,
  sufixo: string
) {
  const nome = `Programação de férias - ${sufixo}`.replace(/[\\/:*?"<>|]/g, "-");
  const dados = linhas.map((l) => valores(l, pessoas.get(l.funcionarioId)));
  if (formato === "csv") {
    const csv = [CABECALHO, ...dados]
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
      .join("\n");
    baixar(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" }), `${nome}.csv`);
    return;
  }
  baixar(
    gerarXlsx({
      nome: "Férias",
      larguras: [48, 25, 23, 25, 25, 22, 16, 10, 36],
      linhas: [
        CABECALHO.map((v): Celula => ({ v, e: "cabecalho" })),
        ...dados.map((l) => l.map((v, i): Celula => ({ v, e: i === 0 ? "texto" : "centro" })))
      ]
    }),
    `${nome}.xlsx`
  );
}

/** Coluna editável (campo de planejamento): "Prazo para pagamento". */
const COLUNA_PRAZO = CABECALHO.indexOf("Prazo para pagamento");
const COLUNA_13 = CABECALHO.indexOf("13º por período");

function CelulaPrazo({ linha, onSalvo }: { linha: LinhaProgramacao; onSalvo: () => void }) {
  const [valor, setValor] = useState(linha.prazoPagamento ?? "");
  const [estado, setEstado] = useState<"" | "salvando" | "salvo">("");
  const [erro, setErro] = useState("");
  React.useEffect(() => setValor(linha.prazoPagamento ?? ""), [linha.prazoPagamento]);

  async function salvar(prazo: string | null) {
    setEstado("salvando");
    setErro("");
    try {
      await api.put(`/ponto/ferias-controle/programacao/${linha.solicitacaoId}/prazo-pagamento`, {
        prazo
      });
      setEstado("salvo");
      onSalvo();
    } catch (e) {
      setEstado("");
      setValor(linha.prazoPagamento ?? "");
      setErro((e as Error).message || "Não foi possível salvar.");
    }
  }

  /* Grava ao sair do campo (digitar a data passa por valores parciais). */
  function confirmar() {
    if (valor === (linha.prazoPagamento ?? "")) return;
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(valor)) {
      setValor(linha.prazoPagamento ?? "");
      return;
    }
    void salvar(valor);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
      <input
        type="date"
        aria-label="Prazo para pagamento"
        value={valor}
        disabled={estado === "salvando"}
        onChange={(e) => setValor(e.target.value)}
        onBlur={confirmar}
        onKeyDown={(e) => e.key === "Enter" && confirmar()}
        style={{
          width: 128,
          padding: "4px 6px",
          fontSize: 12,
          fontFamily: "inherit",
          border: "1px solid rgba(122,30,38,0.22)",
          borderRadius: "var(--radius-md)",
          background: "#fff"
        }}
      />
      {!!linha.prazoLegal && valor > linha.prazoLegal && (
        <span style={{ fontSize: 10.5, color: "var(--red)", fontWeight: 700 }}>
          após o prazo legal ({br(linha.prazoLegal)})
        </span>
      )}
      {linha.prazoAjustado && (
        <button
          type="button"
          onClick={() => void salvar(null)}
          style={{
            background: "none",
            border: "none",
            padding: 0,
            fontSize: 10.5,
            color: "var(--burgundy-600)",
            cursor: "pointer"
          }}
        >
          voltar ao calculado
        </button>
      )}
      {estado === "salvo" && <span style={{ fontSize: 10.5, color: "var(--green)" }}>salvo</span>}
      {erro && (
        <span style={{ fontSize: 10.5, color: "var(--red)", whiteSpace: "normal" }}>{erro}</span>
      )}
    </div>
  );
}

/** Programação de férias com as colunas usadas pelo RH, com download geral ou por pessoa. */
export function ProgramacaoFerias({
  linhas,
  pessoas,
  onSalvo
}: {
  linhas: LinhaProgramacao[];
  pessoas: Map<string, Pessoa>;
  /** Recarrega depois de gravar um campo de planejamento. */
  onSalvo: () => void;
}) {
  const [ano, setAno] = useState("");
  const anos = useMemo(
    () => [...new Set(linhas.map((l) => l.mes.slice(0, 4)).filter(Boolean))].sort(),
    [linhas]
  );
  const visiveis = ano ? linhas.filter((l) => l.mes.startsWith(ano)) : linhas;
  const sufixo = ano || "todos os anos";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select
          aria-label="Ano"
          value={ano}
          onChange={(e) => setAno(e.target.value)}
          style={{
            height: 34,
            padding: "0 10px",
            borderRadius: "var(--radius-md)",
            border: "1px solid rgba(122,30,38,0.18)",
            background: "#fff"
          }}
        >
          <option value="">Todos os anos</option>
          {anos.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={!visiveis.length}
          onClick={() => exportar("xlsx", visiveis, pessoas, sufixo)}
        >
          ⬇ Excel (todos)
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={!visiveis.length}
          onClick={() => exportar("csv", visiveis, pessoas, sufixo)}
        >
          ⬇ CSV (todos)
        </button>
      </div>

      {!visiveis.length && (
        <p style={{ fontSize: 13, color: "var(--ink-500)" }}>
          Nenhuma férias programada para os filtros escolhidos.
        </p>
      )}

      {!!visiveis.length && (
        <div className="card-flat" style={{ padding: 0, overflowX: "auto" }}>
          <table
            className="table-cfo table-cfo-destaque"
            style={{ width: "100%", fontSize: 12.5, tableLayout: "auto" }}
          >
            <thead>
              <tr>
                {CABECALHO.map((c, i) => (
                  <th
                    key={i}
                    style={{
                      textAlign: i === 0 ? "left" : "center",
                      verticalAlign: "bottom",
                      whiteSpace: "normal",
                      padding: "8px 6px",
                      fontSize: 10.5,
                      letterSpacing: "0.02em",
                      lineHeight: 1.3
                    }}
                  >
                    {/* Título longo quebra em duas linhas, sem alargar a coluna. */}
                    <span style={{ display: "inline-block", maxWidth: 96 }}>{c}</span>
                  </th>
                ))}
                <th style={{ textAlign: "center", padding: "8px 6px", fontSize: 10.5 }}>Baixar</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => {
                const pessoa = pessoas.get(l.funcionarioId);
                return (
                  <tr key={l.solicitacaoId}>
                    <td style={{ padding: "8px 8px 8px 12px", minWidth: 150 }}>
                      <strong style={{ display: "block", lineHeight: 1.3 }}>
                        {pessoa?.nome ?? "—"}
                      </strong>
                      <span style={{ fontSize: 11, color: "var(--ink-500)" }}>
                        {pessoa?.matricula ? `Mat. ${pessoa.matricula}` : ""}
                        {l.emAnalise && (
                          <span style={{ color: "#8a6a00", fontWeight: 700 }}> · em análise</span>
                        )}
                      </span>
                    </td>
                    {valores(l, pessoa)
                      .slice(1)
                      .map((v, i) => (
                        <td
                          key={i}
                          style={{
                            textAlign: "center",
                            padding: "8px 6px",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {i + 1 === COLUNA_PRAZO && l.primeiro ? (
                            <CelulaPrazo linha={l} onSalvo={onSalvo} />
                          ) : i + 1 === COLUNA_13 && l.adiantamento13Periodos?.length ? (
                            l.adiantamento13Periodos.map((p) => (
                              <div key={p.inicio} title={`${br(p.inicio)} a ${br(p.fim)}`}>
                                {p.ordem}º:{" "}
                                <strong style={{ color: COR_AD13[p.situacao] }}>
                                  {ROTULO_AD13[p.situacao]}
                                </strong>
                              </div>
                            ))
                          ) : (
                            /* Vários períodos na mesma célula: um por linha. */
                            String(v)
                              .split("; ")
                              .map((t) => <div key={t}>{t}</div>)
                          )}
                        </td>
                      ))}
                    <td style={{ textAlign: "center", padding: "8px 6px", whiteSpace: "nowrap" }}>
                      {(["xlsx", "csv"] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          title={`Baixar a programação de ${pessoa?.nome ?? "funcionário"}`}
                          onClick={() =>
                            exportar(
                              f,
                              visiveis.filter((x) => x.funcionarioId === l.funcionarioId),
                              pessoas,
                              pessoa?.nome ?? "funcionário"
                            )
                          }
                          style={{
                            display: "block",
                            width: "100%",
                            background: "none",
                            border: "none",
                            padding: "1px 0",
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: "var(--burgundy-600)",
                            cursor: "pointer"
                          }}
                        >
                          ⬇ {f === "xlsx" ? "Excel" : "CSV"}
                        </button>
                      ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ margin: 0, fontSize: 11.5, color: "var(--ink-500)" }}>
        As colunas acompanham o dia de hoje: “Período” é o que está em andamento ou o próximo, e
        “Data para restante” são os seguintes. Período encerrado sai daqui e fica no Controle por
        ciclo. Prazo para pagamento é editável (clique na data); sem ajuste, vale 2 dias antes do
        início do período (CLT, art. 145). As demais colunas vêm das aprovações e não se editam
        aqui. Linhas “em análise” ainda não foram aprovadas. 13º “a definir”: registro antigo, com o
        adiantamento pedido sem indicar o período, e mais de um período possível.
      </p>
    </div>
  );
}
