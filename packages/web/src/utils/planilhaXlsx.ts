/**
 * Gera um .xlsx simples (uma aba; cabeçalho em negrito e bordas) sem dependência externa: os XMLs do
 * formato vão num ZIP sem compressão.
 */
export type EstiloCelula = "texto" | "centro" | "cabecalho";

export interface Celula {
  v: string | number;
  e?: EstiloCelula;
}

export interface Planilha {
  nome: string;
  larguras: number[];
  linhas: Celula[][];
}

const ESTILOS: EstiloCelula[] = ["texto", "centro", "cabecalho"];

const esc = (t: string) =>
  [...t]
    .filter((c) => c >= " " || c === "\t" || c === "\n")
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const coluna = (i: number): string =>
  i < 26 ? String.fromCharCode(65 + i) : coluna(Math.floor(i / 26) - 1) + coluna(i % 26);

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(arquivos: Array<[string, string]>): Uint8Array[] {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  /* Data e hora no formato DOS: zeradas (mês/dia 0) são inválidas e o Excel pode recusar o arquivo. */
  const agora = new Date();
  const hora = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1);
  const data =
    ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
  const bloco = (tamanho: number, campos: Array<[number, number, 2 | 4]>) => {
    const b = new Uint8Array(tamanho);
    const d = new DataView(b.buffer);
    for (const [off, val, n] of campos) {
      if (n === 2) d.setUint16(off, val, true);
      else d.setUint32(off, val, true);
    }
    return b;
  };
  for (const [nome, conteudo] of arquivos) {
    const n = enc.encode(nome);
    const dados = enc.encode(conteudo);
    const crc = crc32(dados);
    const local = bloco(30, [
      [0, 0x04034b50, 4],
      [4, 20, 2],
      [6, 0x0800, 2],
      [10, hora, 2],
      [12, data, 2],
      [14, crc, 4],
      [18, dados.length, 4],
      [22, dados.length, 4],
      [26, n.length, 2]
    ]);
    const dir = bloco(46, [
      [0, 0x02014b50, 4],
      [4, 20, 2],
      [6, 20, 2],
      [8, 0x0800, 2],
      [12, hora, 2],
      [14, data, 2],
      [16, crc, 4],
      [20, dados.length, 4],
      [24, dados.length, 4],
      [28, n.length, 2],
      [42, pos, 4]
    ]);
    partes.push(local, n, dados);
    central.push(dir, n);
    pos += local.length + n.length + dados.length;
  }
  const tamanhoCentral = central.reduce((t, b) => t + b.length, 0);
  const fim = bloco(22, [
    [0, 0x06054b50, 4],
    [8, arquivos.length, 2],
    [10, arquivos.length, 2],
    [12, tamanhoCentral, 4],
    [16, pos, 4]
  ]);
  return [...partes, ...central, fim];
}

export function gerarXlsx(p: Planilha): Blob {
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const linhas = p.linhas
    .map((l, i) => {
      const celulas = l
        .map((c, j) => {
          const ref = `${coluna(j)}${i + 1}`;
          const s = ESTILOS.indexOf(c.e ?? "texto") + 1;
          return typeof c.v === "number"
            ? `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`
            : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${i + 1}">${celulas}</row>`;
    })
    .join("");
  const sheet =
    `${XML}<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"/></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="15"/><cols>' +
    p.larguras
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join("") +
    `</cols><sheetData>${linhas}</sheetData>` +
    '<pageMargins left="0.4" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
    '<pageSetup paperSize="9" orientation="landscape"/></worksheet>';

  const borda = (lado: string) => `<${lado} style="thin"><color auto="1"/></${lado}>`;
  const xf = (fonte: number, alinhamento: string) =>
    `<xf numFmtId="0" fontId="${fonte}" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">` +
    `<alignment horizontal="${alinhamento}" vertical="center"/></xf>`;
  const styles =
    `${XML}<styleSheet xmlns="${NS}">` +
    '<fonts count="2"><font><sz val="10"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="2"><border/><border>' +
    `${borda("left")}${borda("right")}${borda("top")}${borda("bottom")}</border></borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    xf(0, "left") +
    xf(0, "center") +
    xf(1, "center") +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    "</styleSheet>";

  const nomeAba = esc(p.nome.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  const arquivos: Array<[string, string]> = [
    [
      "[Content_Types].xml",
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        "</Types>"
    ],
    [
      "_rels/.rels",
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    ],
    [
      "xl/workbook.xml",
      `${XML}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets><sheet name="${nomeAba}" sheetId="1" r:id="rId1"/></sheets></workbook>`
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`
    ],
    ["xl/styles.xml", styles],
    ["xl/worksheets/sheet1.xml", sheet]
  ];
  return new Blob(zip(arquivos) as BlobPart[], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}
