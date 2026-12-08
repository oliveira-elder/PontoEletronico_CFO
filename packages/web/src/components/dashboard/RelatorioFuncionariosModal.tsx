import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../hooks/useApi";
import { useAuth } from "../../auth/AuthContext";
import { hojeBrasiliaISO } from "../../utils/horario-brasilia";
import { gerarXlsx } from "../../utils/planilhaXlsx";
import {
  CATEGORIAS_RELATORIO,
  COLUNAS_PADRAO,
  COLUNAS_RELATORIO,
  CONFIG_PADRAO,
  GRUPOS_COLUNAS,
  colunasEscolhidas,
  filtrarLinhas,
  nomeArquivoRelatorio,
  ordenarLinhas,
  resumoFiltros,
  type ConfigRelatorio,
  type LinhaRelatorioFuncionario
} from "../../utils/relatorioFuncionarios";
import {
  gerarPdfRelatorioFuncionarios,
  planilhaRelatorioFuncionarios
} from "../../utils/relatorioFuncionariosPdf";

const CHAVE_LOCAL = "relatorio-funcionarios-config";

function carregarConfig(formato: "pdf" | "xlsx"): ConfigRelatorio {
  try {
    const salvo = JSON.parse(
      localStorage.getItem(CHAVE_LOCAL) ?? "null"
    ) as Partial<ConfigRelatorio> | null;
    const base = { ...CONFIG_PADRAO, ...(salvo ?? {}) };
    const validas = base.colunas.filter((k) => COLUNAS_RELATORIO.some((c) => c.chave === k));
    return { ...base, colunas: validas.length ? validas : COLUNAS_PADRAO, formato };
  } catch {
    return { ...CONFIG_PADRAO, formato };
  }
}

function baixar(blob: Blob, nome: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

async function carregarLogo(): Promise<{ dataUrl: string; proporcao: number } | null> {
  try {
    const blob = await (await fetch("/logo.png")).blob();
    const dataUrl = await new Promise<string>((ok, erro) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = erro;
      r.readAsDataURL(blob);
    });
    const proporcao = await new Promise<number>((ok) => {
      const img = new Image();
      img.onload = () => ok(img.naturalWidth / Math.max(1, img.naturalHeight));
      img.onerror = () => ok(4.75);
      img.src = dataUrl;
    });
    return { dataUrl, proporcao };
  } catch {
    return null;
  }
}

const secao: React.CSSProperties = {
  border: "1px solid rgba(122,30,38,0.12)",
  borderRadius: "var(--radius-md)",
  padding: "10px 12px",
  display: "flex",
  flexDirection: "column",
  gap: 8
};
const tituloSecao: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 0.4,
  textTransform: "uppercase",
  color: "var(--burgundy-600)"
};
const chip = (ativo: boolean): React.CSSProperties => ({
  padding: "4px 10px",
  borderRadius: 999,
  border: `1px solid ${ativo ? "var(--burgundy-600)" : "rgba(0,0,0,0.15)"}`,
  background: ativo ? "var(--burgundy-600)" : "#fff",
  color: ativo ? "#fff" : "var(--ink-700)",
  fontSize: 12,
  cursor: "pointer"
});
const campo: React.CSSProperties = {
  padding: "6px 8px",
  borderRadius: "var(--radius-md)",
  border: "1px solid rgba(0,0,0,0.18)",
  fontSize: 12.5
};

/**
 * Modal do Dashboard para montar o relatório de funcionários: colunas (e a ordem), filtros,
 * ordenação/agrupamento e título; gera PDF ou Excel no navegador. A última montagem é lembrada.
 */
export function RelatorioFuncionariosModal({
  formatoInicial,
  onClose
}: {
  formatoInicial: "pdf" | "xlsx";
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [cfg, setCfg] = useState<ConfigRelatorio>(() => carregarConfig(formatoInicial));
  const [linhas, setLinhas] = useState<LinhaRelatorioFuncionario[] | null>(null);
  const [erro, setErro] = useState("");
  const [gerando, setGerando] = useState(false);

  useEffect(() => {
    api
      .get<{ linhas: LinhaRelatorioFuncionario[] }>("/ponto/gestao/relatorio-funcionarios")
      .then((r) => setLinhas(r.linhas))
      .catch((e: Error) => setErro(e.message || "Não foi possível carregar os funcionários."));
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const lotacoes = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of linhas ?? []) if (l.lotacaoId) m.set(l.lotacaoId, l.lotacao);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [linhas]);

  const resultado = useMemo(
    () => (linhas ? ordenarLinhas(filtrarLinhas(linhas, cfg), cfg) : []),
    [linhas, cfg]
  );
  const cols = colunasEscolhidas(cfg.colunas);
  const muda = (p: Partial<ConfigRelatorio>) => setCfg((c) => ({ ...c, ...p }));
  const alterna = (lista: string[], v: string) =>
    lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];
  const mover = (k: string, d: -1 | 1) =>
    setCfg((c) => {
      const i = c.colunas.indexOf(k);
      const j = i + d;
      if (i < 0 || j < 0 || j >= c.colunas.length) return c;
      const n = [...c.colunas];
      [n[i], n[j]] = [n[j], n[i]];
      return { ...c, colunas: n };
    });

  async function gerar() {
    if (!cols.length || !resultado.length) return;
    setGerando(true);
    setErro("");
    try {
      localStorage.setItem(CHAVE_LOCAL, JSON.stringify(cfg));
      const hoje = hojeBrasiliaISO();
      if (cfg.formato === "xlsx") {
        baixar(
          gerarXlsx(planilhaRelatorioFuncionarios(resultado, cfg)),
          nomeArquivoRelatorio("xlsx", hoje)
        );
      } else {
        const blob = gerarPdfRelatorioFuncionarios(resultado, cfg, {
          geradoPor: user?.name ?? "Usuário",
          geradoEm: new Date().toLocaleString("pt-BR", {
            timeZone: "America/Sao_Paulo",
            dateStyle: "short",
            timeStyle: "short"
          }),
          filtros: resumoFiltros(cfg, new Map(lotacoes)),
          logo: await carregarLogo()
        });
        baixar(blob, nomeArquivoRelatorio("pdf", hoje));
      }
    } catch (e) {
      setErro((e as Error).message || "Não foi possível gerar o arquivo.");
    } finally {
      setGerando(false);
    }
  }

  return createPortal(
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1500,
        background: "rgba(20,20,20,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16
      }}
    >
      <div
        role="dialog"
        aria-label="Relatório de funcionários"
        style={{
          background: "#fff",
          borderRadius: "var(--radius-lg, 12px)",
          width: "min(1100px, 100%)",
          maxHeight: "92vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 12px 40px rgba(0,0,0,0.25)"
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "14px 18px",
            borderBottom: "1px solid rgba(0,0,0,0.08)"
          }}
        >
          <strong style={{ flex: 1, fontSize: 16 }}>Relatório de funcionários</strong>
          <span style={{ display: "flex", gap: 6 }}>
            {(["pdf", "xlsx"] as const).map((f) => (
              <button
                key={f}
                type="button"
                style={chip(cfg.formato === f)}
                onClick={() => muda({ formato: f })}
              >
                {f === "pdf" ? "PDF" : "Excel"}
              </button>
            ))}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            Fechar
          </button>
        </div>

        <div
          style={{
            overflow: "auto",
            padding: 16,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: 12
          }}
        >
          {/* Colunas */}
          <div style={{ ...secao, gridRow: "span 2" }}>
            <span style={tituloSecao}>Colunas</span>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                style={chip(false)}
                onClick={() => muda({ colunas: COLUNAS_PADRAO })}
              >
                Padrão
              </button>
              <button
                type="button"
                style={chip(false)}
                onClick={() => muda({ colunas: COLUNAS_RELATORIO.map((c) => c.chave) })}
              >
                Todas
              </button>
              <button type="button" style={chip(false)} onClick={() => muda({ colunas: [] })}>
                Nenhuma
              </button>
            </span>
            {GRUPOS_COLUNAS.map((g) => (
              <div key={g}>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: "var(--ink-500)",
                    margin: "4px 0"
                  }}
                >
                  {g}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
                  {COLUNAS_RELATORIO.filter((c) => c.grupo === g).map((c) => (
                    <label
                      key={c.chave}
                      style={{ fontSize: 12.5, display: "flex", gap: 4, alignItems: "center" }}
                    >
                      <input
                        type="checkbox"
                        checked={cfg.colunas.includes(c.chave)}
                        onChange={() => muda({ colunas: alterna(cfg.colunas, c.chave) })}
                      />
                      {c.rotulo}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-500)", marginTop: 6 }}>
              Ordem das colunas
            </div>
            <div style={{ fontSize: 12.5 }}>
              {cols.map((c, i) => (
                <div
                  key={c.chave}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "1px 0" }}
                >
                  <span style={{ flex: 1 }}>
                    {i + 1}. {c.rotulo}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Subir ${c.rotulo}`}
                    disabled={i === 0}
                    onClick={() => mover(c.chave, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Descer ${c.rotulo}`}
                    disabled={i === cols.length - 1}
                    onClick={() => mover(c.chave, 1)}
                  >
                    ↓
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Filtros */}
          <div style={secao}>
            <span style={tituloSecao}>Filtros</span>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {(
                [
                  ["ATIVOS", "Ativos"],
                  ["INATIVOS", "Inativos"],
                  ["TODOS", "Todos"]
                ] as const
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  style={chip(cfg.situacao === v)}
                  onClick={() => muda({ situacao: v })}
                >
                  {l}
                </button>
              ))}
            </span>
            <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {CATEGORIAS_RELATORIO.map((c) => (
                <button
                  key={c.v}
                  type="button"
                  style={chip(cfg.categorias.includes(c.v))}
                  onClick={() => muda({ categorias: alterna(cfg.categorias, c.v) })}
                >
                  {c.l}
                </button>
              ))}
            </span>
            <select
              multiple
              value={cfg.lotacoes}
              onChange={(e) =>
                muda({ lotacoes: [...e.target.selectedOptions].map((o) => o.value) })
              }
              style={{ ...campo, minHeight: 84 }}
              aria-label="Lotações"
            >
              {lotacoes.map(([id, nome]) => (
                <option key={id} value={id}>
                  {nome}
                </option>
              ))}
            </select>
            <span style={{ fontSize: 11, color: "var(--ink-500)" }}>
              Lotação: nenhuma selecionada = todas (Ctrl/Cmd + clique para várias).
            </span>
            <span
              style={{
                display: "flex",
                gap: 10,
                flexWrap: "wrap",
                alignItems: "center",
                fontSize: 12.5
              }}
            >
              <select
                value={cfg.atividade}
                onChange={(e) =>
                  muda({ atividade: e.target.value as ConfigRelatorio["atividade"] })
                }
                style={campo}
                aria-label="Atividade"
              >
                <option value="">Atividade-meio e fim</option>
                <option value="MEIO">Só atividade-meio</option>
                <option value="FIM">Só atividade-fim</option>
              </select>
              <label style={{ display: "flex", gap: 4 }}>
                <input
                  type="checkbox"
                  checked={cfg.soChefes}
                  onChange={(e) => muda({ soChefes: e.target.checked })}
                />
                Só chefes
              </label>
              <label style={{ display: "flex", gap: 4 }}>
                <input
                  type="checkbox"
                  checked={cfg.soAssessores}
                  onChange={(e) => muda({ soAssessores: e.target.checked })}
                />
                Só assessores
              </label>
            </span>
            <input
              type="search"
              value={cfg.busca}
              placeholder="Buscar pelo nome"
              onChange={(e) => muda({ busca: e.target.value })}
              style={campo}
            />
          </div>

          {/* Organização */}
          <div style={secao}>
            <span style={tituloSecao}>Organização</span>
            <label style={{ fontSize: 12.5, display: "flex", flexDirection: "column", gap: 4 }}>
              Título
              <input
                type="text"
                value={cfg.titulo}
                onChange={(e) => muda({ titulo: e.target.value })}
                style={campo}
              />
            </label>
            <span style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12.5 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                Ordenar por
                <select
                  value={cfg.ordenacao}
                  onChange={(e) =>
                    muda({ ordenacao: e.target.value as ConfigRelatorio["ordenacao"] })
                  }
                  style={campo}
                >
                  <option value="nome">Nome</option>
                  <option value="lotacao">Lotação</option>
                  <option value="categoria">Categoria</option>
                  <option value="admissao">Data de admissão</option>
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                Agrupar por
                <select
                  value={cfg.agrupamento}
                  onChange={(e) =>
                    muda({ agrupamento: e.target.value as ConfigRelatorio["agrupamento"] })
                  }
                  style={campo}
                >
                  <option value="">Sem agrupamento</option>
                  <option value="lotacao">Lotação</option>
                  <option value="categoria">Categoria</option>
                </select>
              </label>
            </span>
          </div>

          {/* Prévia */}
          <div style={{ ...secao, gridColumn: "1 / -1" }}>
            <span style={tituloSecao}>
              Prévia ·{" "}
              {linhas
                ? `${resultado.length} funcionário(s) · ${cols.length} coluna(s)`
                : "carregando…"}
            </span>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontSize: 11.5, minWidth: "100%" }}>
                <thead>
                  <tr>
                    {cols.map((c) => (
                      <th
                        key={c.chave}
                        style={{
                          textAlign: "left",
                          padding: "4px 6px",
                          background: "var(--burgundy-600)",
                          color: "#fff",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {c.rotulo}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {resultado.slice(0, 5).map((l) => (
                    <tr key={l.id} style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
                      {cols.map((c) => (
                        <td key={c.chave} style={{ padding: "4px 6px", maxWidth: 260 }}>
                          {c.valor(l) || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {linhas && resultado.length > 5 && (
              <span style={{ fontSize: 11.5, color: "var(--ink-500)" }}>
                … e mais {resultado.length - 5} funcionário(s) no arquivo.
              </span>
            )}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "12px 18px",
            borderTop: "1px solid rgba(0,0,0,0.08)"
          }}
        >
          <span style={{ flex: 1, fontSize: 11.5, color: erro ? "var(--red)" : "var(--ink-500)" }}>
            {erro ||
              "Contém dados pessoais (LGPD): use apenas para fins do RH. A última configuração fica salva neste navegador."}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setCfg(carregarConfigPadrao(cfg.formato))}
          >
            Restaurar padrão
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={gerando || !linhas || !cols.length || !resultado.length}
            onClick={() => void gerar()}
          >
            {gerando ? "Gerando…" : cfg.formato === "pdf" ? "Gerar PDF" : "Gerar Excel"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const carregarConfigPadrao = (formato: "pdf" | "xlsx"): ConfigRelatorio => ({
  ...CONFIG_PADRAO,
  formato
});
