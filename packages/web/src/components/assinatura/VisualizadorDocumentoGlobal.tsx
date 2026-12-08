import React, { useEffect, useState } from "react";
import { api } from "../../hooks/useApi";
import { useAuth } from "../../auth/AuthContext";
import { VisualizadorPdfProtegido } from "./VisualizadorPdfProtegido";

/** Link de documento assinado emitido pela API só para visualização (`&m=v`). */
export const ehLinkSoVisualizacao = (href: string | null | undefined): href is string =>
  !!href && href.startsWith("/uploads/") && /[?&]m=v$/.test(href);

/** Documento final que o RH pode baixar: férias registradas com e-CNPJ ou atestado com ciência. */
const baixavelPeloRh = (href: string) =>
  /\/folhas-ferias\/[^/?]+-selado-\d+\.pdf\?/.test(href) ||
  /^\/uploads\/documentos\/(?!folhas-ferias\/|guias-medicas\/)[^/]+\/[^/?]+\.pdf\?/.test(href);

/**
 * Documentos assinados (férias e atestado) não abrem nem baixam pelo link: qualquer clique em um
 * link só de visualização abre o visualizador protegido (páginas como imagem, com marca d'água).
 * O RH baixa o documento final pelo botão "Baixar" (o servidor confere se o fluxo terminou).
 */
export function VisualizadorDocumentoGlobal() {
  const { hasRole } = useAuth();
  const [doc, setDoc] = useState<{ href: string; titulo: string } | null>(null);
  const [erroBaixar, setErroBaixar] = useState("");
  const papelRh = hasRole("ponto-admin") || hasRole("PONTO_ADMIN") || hasRole("RH_AUDITORIA");

  useEffect(() => {
    const aoClicar = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      const href = a?.getAttribute("href");
      if (!a || !ehLinkSoVisualizacao(href)) return;
      /* Nunca segue o link (nem em nova aba): abre o visualizador protegido. */
      e.preventDefault();
      e.stopPropagation();
      if (e.button > 1) return;
      setErroBaixar("");
      setDoc({
        href,
        titulo: (a.textContent ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim() || "Documento"
      });
    };
    const semMenu = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.("a")?.getAttribute("href");
      if (ehLinkSoVisualizacao(href)) e.preventDefault();
    };
    document.addEventListener("click", aoClicar, true);
    document.addEventListener("auxclick", aoClicar, true);
    document.addEventListener("contextmenu", semMenu, true);
    return () => {
      document.removeEventListener("click", aoClicar, true);
      document.removeEventListener("auxclick", aoClicar, true);
      document.removeEventListener("contextmenu", semMenu, true);
    };
  }, []);

  if (!doc) return null;
  const baixar = async () => {
    setErroBaixar("");
    try {
      const nome = doc.href.split("?")[0].split("/").pop() ?? "documento.pdf";
      await api.download(`/documentos/baixar?url=${encodeURIComponent(doc.href)}`, nome);
    } catch (e) {
      setErroBaixar((e as Error).message || "Não foi possível baixar o documento.");
    }
  };
  return (
    <VisualizadorPdfProtegido
      caminho={`/documentos/visualizar?url=${encodeURIComponent(doc.href)}`}
      titulo={doc.titulo}
      onClose={() => setDoc(null)}
      acoes={
        papelRh && baixavelPeloRh(doc.href) ? (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {erroBaixar && (
              <span style={{ color: "#B42318", fontSize: 12, maxWidth: 320 }}>{erroBaixar}</span>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={baixar}>
              Baixar
            </button>
          </span>
        ) : undefined
      }
    />
  );
}
