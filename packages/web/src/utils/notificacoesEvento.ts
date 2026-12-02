/**
 * Avisa as outras partes da tela (o sino do topo, em outras abas do navegador) que as notificações do
 * usuário mudaram, para o contador atualizar na hora, sem F5.
 */
const EVENTO = "notificacoes:mudaram";
const CANAL = "notificacoes";

function canal(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CANAL) : null;
  } catch {
    return null;
  }
}

/** Chame depois de marcar notificação(ões) como lida(s) (ou de qualquer mudança). */
export function avisarNotificacoesMudaram(): void {
  window.dispatchEvent(new Event(EVENTO));
  const c = canal();
  c?.postMessage("mudaram");
  c?.close();
}

/** Escuta mudanças feitas nesta aba ou em outra; devolve a função que cancela. */
export function aoNotificacoesMudarem(ouvinte: () => void): () => void {
  window.addEventListener(EVENTO, ouvinte);
  const c = canal();
  if (c) c.onmessage = ouvinte;
  return () => {
    window.removeEventListener(EVENTO, ouvinte);
    c?.close();
  };
}
