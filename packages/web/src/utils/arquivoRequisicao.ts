/** Formatos aceitos nas Requisições do RH — o backend confere de novo (utils/arquivo-requisicao.ts). */
export const ACEITOS_REQUISICAO =
  ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv";

export const ROTULO_FORMATOS = "PDF, imagem, Word, Excel, PowerPoint, texto ou CSV, até 10 MB";

/** Mensagem de erro do arquivo escolhido, ou `null` se pode enviar. */
export function erroArquivoRequisicao(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ACEITOS_REQUISICAO.split(",").includes(`.${ext}`)) {
    return `Formato “.${ext}” não aceito. Envie ${ROTULO_FORMATOS}.`;
  }
  if (file.size > 10 * 1024 * 1024) return "O arquivo passa de 10 MB.";
  return null;
}
