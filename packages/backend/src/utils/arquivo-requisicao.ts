/**
 * Arquivos aceitos nas Requisições do RH (envio e resposta): PDF, imagens, documentos de escritório e
 * texto. A extensão vem do nome (ou do tipo informado) e o conteúdo precisa combinar com ela.
 * Ficam de fora: executáveis, HTML/SVG/scripts, arquivos com macro (.docm, .xlsm) e compactados.
 */
type Familia = "pdf" | "png" | "jpg" | "zip" | "ole" | "rtf" | "texto";

export const EXTENSOES_REQUISICAO: Record<string, Familia> = {
  pdf: "pdf",
  png: "png",
  jpg: "jpg",
  jpeg: "jpg",
  docx: "zip",
  xlsx: "zip",
  pptx: "zip",
  odt: "zip",
  ods: "zip",
  odp: "zip",
  doc: "ole",
  xls: "ole",
  ppt: "ole",
  rtf: "rtf",
  txt: "texto",
  csv: "texto"
};

const EXTENSAO_DO_TIPO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "application/msword": "doc",
  "application/vnd.ms-excel": "xls",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.oasis.opendocument.text": "odt",
  "application/vnd.oasis.opendocument.spreadsheet": "ods",
  "application/vnd.oasis.opendocument.presentation": "odp",
  "application/rtf": "rtf",
  "text/rtf": "rtf",
  "text/plain": "txt",
  "text/csv": "csv"
};

export const MENSAGEM_FORMATO =
  "Formato de arquivo não aceito. Envie PDF, imagem (JPG, PNG), Word, Excel, PowerPoint, OpenDocument, RTF, TXT ou CSV (sem macros).";

const comeca = (b: Buffer, bytes: number[]) => bytes.every((x, i) => b[i] === x);

function confere(familia: Familia, b: Buffer): boolean {
  if (familia === "pdf") return b.subarray(0, 5).toString("latin1") === "%PDF-";
  if (familia === "png") return comeca(b, [0x89, 0x50, 0x4e, 0x47]);
  if (familia === "jpg") return comeca(b, [0xff, 0xd8, 0xff]);
  if (familia === "zip") return comeca(b, [0x50, 0x4b, 0x03, 0x04]);
  if (familia === "ole") return comeca(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  if (familia === "rtf") return b.subarray(0, 5).toString("latin1") === "{\\rtf";
  /* Texto: sem bytes nulos e sem marcação que o navegador possa executar. */
  const inicio = b.subarray(0, 2000).toString("latin1").trimStart().toLowerCase();
  return !b.includes(0) && !/^<(!doctype|html|script|svg)/.test(inicio);
}

/** Extensão e conteúdo do anexo; `null` quando o formato não é aceito. */
export function lerArquivoRequisicao(
  base64: string,
  nomeArquivo?: string | null
): { ext: string; buffer: Buffer } | null {
  const tipo = /^data:([^;,]*)/.exec(base64)?.[1]?.toLowerCase() ?? "";
  const buffer = Buffer.from(base64.replace(/^data:[^,]*,/, ""), "base64");
  if (!buffer.length) return null;
  const doNome = /\.([a-z0-9]{1,5})$/i.exec((nomeArquivo ?? "").trim())?.[1]?.toLowerCase();
  /* Sem nome (cliente antigo): usa o tipo informado; octet-stream era tratado como PDF. */
  const ext =
    doNome ?? EXTENSAO_DO_TIPO[tipo] ?? (tipo === "application/octet-stream" ? "pdf" : "");
  const familia = Object.prototype.hasOwnProperty.call(EXTENSOES_REQUISICAO, ext)
    ? EXTENSOES_REQUISICAO[ext]
    : undefined;
  if (!familia || !confere(familia, buffer)) return null;
  return { ext: ext === "jpeg" ? "jpg" : ext, buffer };
}
