import { jsPDF } from "jspdf";
import type { Celula, Planilha } from "./planilhaXlsx";
import {
  agruparLinhas,
  colunasEscolhidas,
  type ConfigRelatorio,
  type LinhaRelatorioFuncionario
} from "./relatorioFuncionarios";

/** Fonte padrão do PDF (WinAnsi): troca caracteres fora dela (ex.: sinal de menos Unicode). */
const pdfTxt = (s: string) => s.replace(/−/g, "-").replace(/[‘’]/g, "'");

/**
 * Larguras das colunas: cada uma recebe no mínimo o necessário para não cortar palavras do
 * cabeçalho nem valores curtos (CPF, telefone, datas: inteiros); o espaço que sobra é dividido
 * pelo peso da coluna. Se nem o mínimo couber, tudo é reduzido na mesma proporção.
 */
function largurasColunas(
  doc: jsPDF,
  cols: ReturnType<typeof colunasEscolhidas>,
  linhas: LinhaRelatorioFuncionario[],
  util: number,
  fonte: number,
  pad: number
): number[] {
  const largura = (t: string, negrito: boolean) => {
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.setFontSize(fonte);
    return doc.getTextWidth(pdfTxt(t));
  };
  const minimos = cols.map((c) => {
    const valores = linhas.map((l) => c.valor(l)).filter(Boolean);
    const curtos = valores.every((v) => v.length <= 16);
    const tokens = curtos ? valores : valores.flatMap((v) => v.split(/\s+/));
    const maiorValor = Math.max(0, ...tokens.map((t) => largura(t, false)));
    const maiorCab = Math.max(0, ...c.rotulo.split(/\s+/).map((t) => largura(t, true)));
    return Math.max(maiorValor, maiorCab) + 2 * pad + 0.6;
  });
  const soma = minimos.reduce((a, b) => a + b, 0);
  if (soma >= util) return minimos.map((m) => (m / soma) * util);
  const pesoTotal = cols.reduce((s, c) => s + c.largura, 0) || 1;
  const sobra = util - soma;
  return minimos.map((m, i) => m + (cols[i].largura / pesoTotal) * sobra);
}

export interface CabecalhoRelatorio {
  geradoPor: string;
  /** "dd/mm/aaaa hh:mm" em Brasília. */
  geradoEm: string;
  filtros: string;
  /** Logo do CFO (data URL PNG) e proporção largura/altura. */
  logo?: { dataUrl: string; proporcao: number } | null;
}

/**
 * Relatório de funcionários em PDF: A4 (paisagem com mais de 6 colunas), logo do CFO no topo,
 * tabela com quebra de linha nas células, cabeçalho da tabela repetido em cada página e
 * rodapé "Página X de Y" com o aviso de dados pessoais.
 */
export function gerarPdfRelatorioFuncionarios(
  linhas: LinhaRelatorioFuncionario[],
  cfg: ConfigRelatorio,
  cab: CabecalhoRelatorio
): Blob {
  const cols = colunasEscolhidas(cfg.colunas);
  const paisagem = cols.length > 6;
  const doc = new jsPDF({
    unit: "mm",
    format: "a4",
    orientation: paisagem ? "landscape" : "portrait"
  });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 12;
  const util = W - 2 * M;
  const FONTE = cols.length > 10 ? 6.5 : 7.5;
  const LH = FONTE * 0.42;
  const PAD = 1.4;
  const larg = largurasColunas(doc, cols, linhas, util, FONTE, PAD);
  const vinho: [number, number, number] = [122, 30, 38];

  let y = M;

  const cabecalhoPagina = (primeira: boolean) => {
    y = M;
    if (primeira) {
      if (cab.logo) {
        const lw = 46;
        doc.addImage(cab.logo.dataUrl, "PNG", M, y, lw, lw / cab.logo.proporcao);
        y += lw / cab.logo.proporcao + 4;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(...vinho);
      doc.text(pdfTxt(cfg.titulo || "Relatório de funcionários"), M, y + 4);
      y += 9;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 80);
      doc.text(
        pdfTxt(
          `${linhas.length} funcionário(s) · gerado em ${cab.geradoEm} (Brasília) por ${cab.geradoPor}`
        ),
        M,
        y
      );
      y += 4.2;
      const filtros = doc.splitTextToSize(pdfTxt(`Filtros: ${cab.filtros}`), util) as string[];
      doc.text(filtros, M, y);
      y += filtros.length * 3.8 + 2;
    }
    /* Cabeçalho da tabela. */
    doc.setFont("helvetica", "bold");
    doc.setFontSize(FONTE);
    const tit = cols.map(
      (c, i) => doc.splitTextToSize(pdfTxt(c.rotulo), larg[i] - 2 * PAD) as string[]
    );
    const h = Math.max(...tit.map((t) => t.length)) * LH + 2 * PAD;
    doc.setFillColor(...vinho);
    doc.rect(M, y, util, h, "F");
    doc.setTextColor(255, 255, 255);
    let x = M;
    tit.forEach((t, i) => {
      doc.text(t, x + PAD, y + PAD + LH * 0.8);
      x += larg[i];
    });
    y += h;
    doc.setFont("helvetica", "normal");
    doc.setTextColor(30, 30, 30);
  };

  const limite = H - M - 8;
  cabecalhoPagina(true);
  let zebra = false;

  for (const grupo of agruparLinhas(linhas, cfg.agrupamento)) {
    if (grupo.titulo) {
      if (y + 7 > limite) {
        doc.addPage();
        cabecalhoPagina(false);
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(FONTE + 1);
      doc.setTextColor(...vinho);
      doc.text(pdfTxt(`${grupo.titulo} (${grupo.linhas.length})`), M, y + 4.6);
      y += 6.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(FONTE);
      doc.setTextColor(30, 30, 30);
    }
    for (const l of grupo.linhas) {
      const cel = cols.map(
        (c, i) => doc.splitTextToSize(pdfTxt(c.valor(l) || "-"), larg[i] - 2 * PAD) as string[]
      );
      const h = Math.max(...cel.map((t) => t.length)) * LH + 2 * PAD;
      if (y + h > limite) {
        doc.addPage();
        cabecalhoPagina(false);
      }
      if (zebra) {
        doc.setFillColor(247, 244, 242);
        doc.rect(M, y, util, h, "F");
      }
      zebra = !zebra;
      let x = M;
      cel.forEach((t, i) => {
        doc.text(t, x + PAD, y + PAD + LH * 0.8);
        x += larg[i];
      });
      doc.setDrawColor(225, 220, 218);
      doc.line(M, y + h, M + util, y + h);
      y += h;
    }
  }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(120, 120, 120);
    doc.text(
      "Uso interno do CFO - contém dados pessoais protegidos pela LGPD (Lei 13.709/2018).",
      M,
      H - M + 2
    );
    doc.text(`Página ${p} de ${total}`, W - M, H - M + 2, { align: "right" });
  }
  return doc.output("blob");
}

/** Mesma montagem em planilha: cabeçalho, uma linha por funcionário e a coluna do grupo, se houver. */
export function planilhaRelatorioFuncionarios(
  linhas: LinhaRelatorioFuncionario[],
  cfg: ConfigRelatorio
): Planilha {
  const cols = colunasEscolhidas(cfg.colunas);
  const chaveGrupo =
    cfg.agrupamento === "lotacao" ? "lotacao" : cfg.agrupamento === "categoria" ? "categoria" : "";
  /* Agrupado: a coluna do grupo vai primeiro (se já estiver escolhida, é só movida). */
  const ordem = chaveGrupo
    ? [...colunasEscolhidas([chaveGrupo]), ...cols.filter((c) => c.chave !== chaveGrupo)]
    : cols;
  return {
    nome: "Funcionários",
    larguras: ordem.map((c) => Math.max(10, Math.min(60, c.largura + 4))),
    linhas: [
      ordem.map((c): Celula => ({ v: c.rotulo, e: "cabecalho" })),
      ...linhas.map((l) => ordem.map((c): Celula => ({ v: c.valor(l), e: "texto" })))
    ]
  };
}
