import { Injectable, Logger, BadRequestException, Optional } from "@nestjs/common";
import { SeloIcpService } from "../selo-icp/selo-icp.service";
import { join } from "path";
import { mkdir, writeFile, unlink, readFile } from "fs/promises";
import { existsSync, readFileSync } from "fs";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { codigoCienciaGestorExibido } from "../../utils/assinatura-codigo";

type SharpChain = {
  resize(opts: {
    width: number;
    height: number;
    fit: "inside";
    withoutEnlargement: boolean;
  }): SharpChain;
  jpeg(opts: { quality: number }): SharpChain;
  toFile(path: string): Promise<{ size: number }>;
};

function tryLoadSharp(): ((input: Buffer) => SharpChain) | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
    return require("sharp") as (input: Buffer) => SharpChain;
  } catch {
    return null;
  }
}

export interface CienciaGestorAssinaturaMeta {
  gestorNome: string;
  assinadoEm: Date;
  ipReal: string;
  ipGateway?: string | null;
  userAgent?: string | null;
}

function loadAssetBytes(filename: string): Buffer | null {
  const cwd = process.cwd();
  const candidates = [
    join(cwd, "src", "assets", filename),
    join(cwd, "dist", "assets", filename),
    join(cwd, "packages", "backend", "src", "assets", filename),
    join(cwd, "packages", "backend", "dist", "assets", filename)
  ];
  for (const p of candidates) {
    if (existsSync(p)) return readFileSync(p);
  }
  return null;
}

function shortUserAgent(ua: string | null | undefined): string {
  if (!ua) return "—";
  let browser = "Navegador";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/.test(ua)) browser = "Opera";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua)) browser = "Safari";
  let os = "";
  if (/Windows NT 10/.test(ua)) os = "Windows 10/11";
  else if (/Windows/.test(ua)) os = "Windows";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad|iOS/.test(ua)) os = "iOS";
  else if (/Mac OS X/.test(ua)) os = "macOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return os ? `${browser} • ${os}` : browser;
}

function formatDateTimeBr(d: Date): string {
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

@Injectable()
export class DocumentoService {
  constructor(@Optional() private readonly seloIcp?: SeloIcpService) {}

  /**
   * Registro final com e-CNPJ (só no aceite do RH, depois de todas as assinaturas): sela a cópia
   * assinada e grava um arquivo novo `…-selado-<ts>.pdf` ao lado dela (a cópia assinada é mantida).
   * Falha se o certificado não estiver configurado — nunca grava um "selado" sem selo.
   */
  async selarDocumentoFinal(params: {
    url: string;
    motivo: string;
    registro: { porNome: string; em: Date };
  }): Promise<string> {
    if (!this.seloIcp) {
      throw new BadRequestException("Certificado e-CNPJ não configurado no servidor.");
    }
    const m = /^\/uploads\/documentos\/folhas-ferias\/([^/]+)-assinado-\d+\.pdf$/.exec(params.url);
    if (!m) {
      throw new BadRequestException(
        "Só a cópia assinada do documento de férias pode ser registrada."
      );
    }
    const origem = this.resolveDocumentoPath(params.url);
    if (!existsSync(origem)) {
      throw new BadRequestException("Arquivo assinado não encontrado para o registro com e-CNPJ.");
    }
    const pdfDoc = await PDFDocument.load(await readFile(origem), { ignoreEncryption: true });
    await this.aplicarSeloCfo(pdfDoc, params.registro);
    const r = await this.seloIcp.selarPdf(Buffer.from(await pdfDoc.save()), {
      razaoSocial: "Conselho Federal de Odontologia",
      motivo: params.motivo
    });
    if (!r.selado) {
      throw new BadRequestException(
        `Não foi possível registrar com e-CNPJ: ${r.motivo ?? "certificado indisponível"}.`
      );
    }
    const filename = `${m[1]}-selado-${Date.now()}.pdf`;
    await writeFile(join(this.baseDir, "folhas-ferias", filename), r.pdf);
    const relUrl = `${this.urlPrefix}/folhas-ferias/${filename}`;
    this.logger.log(`Documento de férias registrado com e-CNPJ → ${relUrl}`);
    return relUrl;
  }

  private readonly logger = new Logger(DocumentoService.name);

  private get baseDir(): string {
    const dir = process.env.UPLOAD_DIR ?? join(process.cwd(), "uploads");
    return join(dir, "documentos");
  }

  private get urlPrefix(): string {
    return "/uploads/documentos";
  }

  async salvarDocumento(params: {
    funcionarioId: string;
    solicitacaoId: string;
    arquivoBase64: string;
    mimeType?: string;
  }): Promise<string> {
    const { funcionarioId, solicitacaoId, arquivoBase64, mimeType } = params;

    const base64Data = arquivoBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const dirPath = join(this.baseDir, funcionarioId);
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }

    const isPdf =
      mimeType === "application/pdf" || arquivoBase64.startsWith("data:application/pdf");

    let filename: string;
    let relUrl: string;

    if (isPdf) {
      filename = `${solicitacaoId}.pdf`;
      const filePath = join(dirPath, filename);
      await writeFile(filePath, buffer);
      relUrl = `${this.urlPrefix}/${funcionarioId}/${filename}`;
    } else {
      // Imagem — processa com sharp para normalizar e limitar tamanho
      filename = `${solicitacaoId}.jpg`;
      const filePath = join(dirPath, filename);
      const sharp = tryLoadSharp();
      if (sharp) {
        try {
          await sharp(buffer)
            .resize({ width: 1600, height: 2400, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 90 })
            .toFile(filePath);
        } catch (e) {
          /* Arquivo que não é imagem (ex.: .docx): resposta clara em vez de erro 500. */
          this.logger.warn(
            `Arquivo recusado (não é imagem/PDF): ${e instanceof Error ? e.message : e}`
          );
          throw new BadRequestException(
            "Formato de arquivo não aceito. Envie um PDF ou uma imagem (JPG, PNG). Documentos Word (.docx) devem ser salvos como PDF."
          );
        }
      } else {
        await writeFile(filePath, buffer);
      }
      relUrl = `${this.urlPrefix}/${funcionarioId}/${filename}`;
    }

    this.logger.log(`Documento salvo → ${relUrl}`);
    return relUrl;
  }

  async excluirDocumento(url: string): Promise<void> {
    if (!url) return;
    const relative = url.replace(/^\/uploads\/documentos\//, "");
    const filePath = join(this.baseDir, relative);
    if (existsSync(filePath)) {
      await unlink(filePath).catch(() => {});
    }
  }

  // Salvar PDF da guia médica individual enviada pelo RH para uma solicitação específica
  async salvarGuiaMedica(solicitacaoId: string, arquivoBase64: string): Promise<string> {
    const dirPath = join(this.baseDir, "guias-medicas");
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }
    const base64Data = arquivoBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");
    const filename = `${solicitacaoId}.pdf`;
    await writeFile(join(dirPath, filename), buffer);
    const relUrl = `${this.urlPrefix}/guias-medicas/${filename}`;
    this.logger.log(`Guia médica salva → ${relUrl}`);
    return relUrl;
  }

  /**
   * Documento de férias enviado pelo RH (aviso, recibo, outros). Cada arquivo tem nome
   * próprio — a folha antiga usava `<id>.pdf` e um envio sobrescreveria o outro.
   */
  async salvarDocumentoFerias(params: {
    solicitacaoId: string;
    ordem: number;
    tipo: string;
    arquivoBase64: string;
    mimeType?: string;
  }): Promise<string> {
    const dirPath = join(this.baseDir, "folhas-ferias");
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }
    const mime =
      params.mimeType ??
      /^data:([^;]+);base64,/.exec(params.arquivoBase64)?.[1] ??
      "application/pdf";
    const ext = mime.includes("png")
      ? "png"
      : mime.includes("jpeg") || mime.includes("jpg")
        ? "jpg"
        : "pdf";
    const base64Data = params.arquivoBase64.replace(/^data:[^;]+;base64,/, "");
    const tipo = params.tipo.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const filename = `${params.solicitacaoId}-${params.ordem}-${tipo}-${Date.now()}.${ext}`;
    await writeFile(join(dirPath, filename), Buffer.from(base64Data, "base64"));
    const relUrl = `${this.urlPrefix}/folhas-ferias/${filename}`;
    this.logger.log(`Documento de férias salvo → ${relUrl}`);
    return relUrl;
  }

  // Salvar documento de retorno da consulta (aptidão/inaptidão) enviado pelo funcionário
  async salvarDocumentoRetorno(params: {
    funcionarioId: string;
    solicitacaoId: string;
    arquivoBase64: string;
    mimeType?: string;
  }): Promise<string> {
    const { funcionarioId, solicitacaoId, arquivoBase64, mimeType } = params;

    const base64Data = arquivoBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const dirPath = join(this.baseDir, funcionarioId);
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }

    const isPdf =
      mimeType === "application/pdf" || arquivoBase64.startsWith("data:application/pdf");

    let filename: string;
    const filePath = (ext: string) => join(dirPath, `${solicitacaoId}-retorno.${ext}`);

    if (isPdf) {
      filename = `${solicitacaoId}-retorno.pdf`;
      await writeFile(filePath("pdf"), buffer);
    } else {
      filename = `${solicitacaoId}-retorno.jpg`;
      const sharp = tryLoadSharp();
      if (sharp) {
        await sharp(buffer)
          .resize({ width: 1600, height: 2400, fit: "inside", withoutEnlargement: true })
          .jpeg({ quality: 90 })
          .toFile(filePath("jpg"));
      } else {
        await writeFile(filePath("jpg"), buffer);
      }
    }

    const relUrl = `${this.urlPrefix}/${funcionarioId}/${filename}`;
    this.logger.log(`Documento de retorno salvo → ${relUrl}`);
    return relUrl;
  }

  /** Documento enviado pelo funcionário ao RH (fora de solicitações) */
  async salvarDocumentoRhEnvio(params: {
    funcionarioId: string;
    documentoId: string;
    arquivoBase64: string;
    mimeType?: string;
  }): Promise<string> {
    const { funcionarioId, documentoId, arquivoBase64, mimeType } = params;

    const base64Data = arquivoBase64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(base64Data, "base64");

    const dirPath = join(this.baseDir, funcionarioId, "rh-envios");
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }

    const isPdf =
      mimeType === "application/pdf" || arquivoBase64.startsWith("data:application/pdf");

    const filename = isPdf ? `${documentoId}.pdf` : `${documentoId}.jpg`;
    const filePath = join(dirPath, filename);

    if (isPdf) {
      await writeFile(filePath, buffer);
    } else {
      const sharp = tryLoadSharp();
      if (sharp) {
        try {
          await sharp(buffer)
            .resize({ width: 1600, height: 2400, fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 90 })
            .toFile(filePath);
        } catch (e) {
          /* Arquivo que não é imagem (ex.: .docx): resposta clara em vez de erro 500. */
          this.logger.warn(
            `Arquivo recusado (não é imagem/PDF): ${e instanceof Error ? e.message : e}`
          );
          throw new BadRequestException(
            "Formato de arquivo não aceito. Envie um PDF ou uma imagem (JPG, PNG). Documentos Word (.docx) devem ser salvos como PDF."
          );
        }
      } else {
        await writeFile(filePath, buffer);
      }
    }

    const relUrl = `${this.urlPrefix}/${funcionarioId}/rh-envios/${filename}`;
    this.logger.log(`Documento RH enviado → ${relUrl}`);
    return relUrl;
  }

  /**
   * Converte o atestado (PDF ou imagem) em PDF assinado com ciência do gestor
   * no canto superior esquerdo de todas as páginas — selo + metadados (nome, data, IP, dispositivo).
   * Retorna a nova URL do PDF assinado.
   */
  async assinarAtestadoCienciaGestor(params: {
    documentoUrl: string;
    funcionarioId: string;
    solicitacaoId: string;
    assinatura: CienciaGestorAssinaturaMeta;
  }): Promise<string> {
    const { documentoUrl, funcionarioId, solicitacaoId, assinatura } = params;
    const filePath = this.resolveDocumentoPath(documentoUrl);
    if (!existsSync(filePath)) {
      throw new BadRequestException("Documento do atestado não encontrado para assinatura.");
    }

    const fileBuf = await readFile(filePath);
    const lower = documentoUrl.toLowerCase();
    const isPdf = lower.endsWith(".pdf");

    let pdfDoc: PDFDocument;
    if (isPdf) {
      pdfDoc = await PDFDocument.load(fileBuf, { ignoreEncryption: true });
    } else {
      pdfDoc = await this.imagemParaPdf(fileBuf, lower);
    }

    await this.aplicarSeloCienciaGestor(pdfDoc, assinatura);

    const dirPath = join(this.baseDir, funcionarioId);
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }

    const pdfFilename = `${solicitacaoId}.pdf`;
    const pdfPath = join(dirPath, pdfFilename);
    /* Atestado nunca recebe o e-CNPJ: valem só as assinaturas internas (funcionário, chefe, RH). */
    await writeFile(pdfPath, await pdfDoc.save());

    // Remove arquivo anterior se o path mudou (ex.: .jpg → .pdf ou id temporário)
    if (filePath !== pdfPath) {
      await unlink(filePath).catch(() => {});
    }

    const relUrl = `${this.urlPrefix}/${funcionarioId}/${pdfFilename}`;
    this.logger.log(`Atestado assinado (ciência gestor) → ${relUrl}`);
    return relUrl;
  }

  /**
   * Funcionário assina pelo sistema um documento de férias enviado pelo RH: aplica o selo
   * de assinatura digital (nome, data/hora de Brasília, IP, navegador, código) em todas as
   * páginas e salva uma cópia assinada — o original do RH é mantido.
   */
  async assinarDocumentoFerias(params: {
    documentoUrl: string;
    solicitacaoId: string;
    ordem: number;
    assinatura: CienciaGestorAssinaturaMeta;
  }): Promise<string> {
    const filePath = this.resolveDocumentoPath(params.documentoUrl);
    if (!existsSync(filePath)) {
      throw new BadRequestException("Documento de férias não encontrado para assinatura.");
    }
    const fileBuf = await readFile(filePath);
    const lower = params.documentoUrl.toLowerCase();
    const pdfDoc = lower.endsWith(".pdf")
      ? await PDFDocument.load(fileBuf, { ignoreEncryption: true })
      : await this.imagemParaPdf(fileBuf, lower, "RODAPE");
    await this.aplicarSeloCienciaGestor(pdfDoc, params.assinatura, "Assinado por", "RODAPE");

    const dirPath = join(this.baseDir, "folhas-ferias");
    if (!existsSync(dirPath)) {
      await mkdir(dirPath, { recursive: true });
    }
    const filename = `${params.solicitacaoId}-${params.ordem}-assinado-${Date.now()}.pdf`;
    /* Sem e-CNPJ aqui: o registro institucional só acontece no aceite do RH (selarDocumentoFinal). */
    await writeFile(join(dirPath, filename), await pdfDoc.save());
    const relUrl = `${this.urlPrefix}/folhas-ferias/${filename}`;
    this.logger.log(`Documento de férias assinado → ${relUrl}`);
    return relUrl;
  }

  private resolveDocumentoPath(url: string): string {
    const relative = url.replace(/^\/uploads\/documentos\//, "");
    return join(this.baseDir, relative);
  }

  private async imagemParaPdf(
    imageBuf: Buffer,
    urlLower: string,
    posicaoSelo: "TOPO" | "RODAPE" = "TOPO"
  ): Promise<PDFDocument> {
    const pdfDoc = await PDFDocument.create();
    const isPng = urlLower.endsWith(".png");
    const embedded = isPng ? await pdfDoc.embedPng(imageBuf) : await pdfDoc.embedJpg(imageBuf);

    // A4: encaixa a imagem preservando proporção, com margem superior para o selo
    const A4_W = 595.28;
    const A4_H = 841.89;
    const marginX = 28;
    /* Espaço livre para o selo: no topo (atestado) ou no rodapé (documentos de férias). */
    const marginTop = posicaoSelo === "TOPO" ? 88 : 28;
    const marginBottom = posicaoSelo === "RODAPE" ? 88 : 28;
    const maxW = A4_W - marginX * 2;
    const maxH = A4_H - marginTop - marginBottom;
    const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    const x = (A4_W - drawW) / 2;
    const y = marginBottom + (maxH - drawH) / 2;

    const page = pdfDoc.addPage([A4_W, A4_H]);
    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    return pdfDoc;
  }

  private async aplicarSeloCienciaGestor(
    pdfDoc: PDFDocument,
    assinatura: CienciaGestorAssinaturaMeta,
    /** Rótulo da 1ª linha do selo: "Ciência" (chefe) ou "Assinado por" (funcionário). */
    rotulo = "Ciência",
    /** Topo (atestado) ou rodapé (documentos de férias), no canto esquerdo. */
    posicao: "TOPO" | "RODAPE" = "TOPO"
  ): Promise<void> {
    const pages = pdfDoc.getPages();
    if (!pages.length) {
      throw new BadRequestException("O PDF não possui páginas.");
    }
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const burgundy = rgb(0.42, 0.09, 0.16);
    const ink = rgb(0.2, 0.2, 0.22);
    const muted = rgb(0.4, 0.4, 0.45);

    const marginLeft = 18;
    const marginTop = 14;
    const boxH = 62;

    /* Logo oficial do CFO no lugar de ícone (documento oficial não leva ícone). */
    const logoBytes = loadAssetBytes("logo.png");
    const logo = logoBytes ? await pdfDoc.embedPng(logoBytes) : null;
    const logoW = 78;
    const logoH = logo ? (logo.height / logo.width) * logoW : 0;

    const hash = codigoCienciaGestorExibido(
      assinatura.gestorNome,
      assinatura.assinadoEm,
      assinatura.ipReal,
      assinatura.userAgent
    );

    const linhas: { text: string; size: number; bold?: boolean; color: ReturnType<typeof rgb> }[] =
      [
        {
          text: `${rotulo}: ${assinatura.gestorNome}`,
          size: 7,
          bold: true,
          color: ink
        },
        {
          text: `Em ${formatDateTimeBr(assinatura.assinadoEm)}`,
          size: 6,
          color: muted
        },
        {
          text: `IP ${assinatura.ipReal}${assinatura.ipGateway && assinatura.ipGateway !== assinatura.ipReal ? ` · GW ${assinatura.ipGateway}` : ""}`,
          size: 5.5,
          color: muted
        },
        {
          text: `${shortUserAgent(assinatura.userAgent)} · ${hash}`,
          size: 5,
          color: muted
        }
      ];

    // Mesmo atesto em todas as páginas, canto esquerdo (topo ou rodapé), sem fundo branco
    for (const page of pages) {
      const { height: pageH } = page.getSize();
      /* Rodapé: 24pt acima da borda para não cortar na impressão. */
      const boxBottom = posicao === "RODAPE" ? 24 : pageH - marginTop - boxH;

      let textStartY = boxBottom + boxH - 12;
      if (logo) {
        page.drawImage(logo, {
          x: marginLeft,
          y: boxBottom + boxH - logoH,
          width: logoW,
          height: logoH
        });
        textStartY = boxBottom + boxH - logoH - 9;
      }
      page.drawText("Assinado digitalmente · Ponto Eletrônico CFO", {
        x: marginLeft,
        y: textStartY,
        size: 6.5,
        font: fontBold,
        color: burgundy
      });
      textStartY -= 9;

      let y = textStartY;
      for (const linha of linhas) {
        page.drawText(linha.text.slice(0, 72), {
          x: marginLeft,
          y,
          size: linha.size,
          font: linha.bold ? fontBold : font,
          color: linha.color
        });
        y -= linha.size + 2.5;
      }
    }
  }

  /**
   * Selo visível do registro com e-CNPJ: "Assinado digitalmente pelo CFO", no canto inferior
   * direito de todas as páginas (o do funcionário fica à esquerda), com quem conferiu no RH,
   * data/hora de Brasília e a validade do certificado. A assinatura PAdES vem em seguida.
   */
  private async aplicarSeloCfo(
    pdfDoc: PDFDocument,
    registro: { porNome: string; em: Date }
  ): Promise<void> {
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const burgundy = rgb(0.42, 0.09, 0.16);
    const ink = rgb(0.2, 0.2, 0.22);
    const muted = rgb(0.4, 0.4, 0.45);
    const logoBytes = loadAssetBytes("logo.png");
    const logo = logoBytes ? await pdfDoc.embedPng(logoBytes) : null;
    const logoW = 78;
    const logoH = logo ? (logo.height / logo.width) * logoW : 0;
    const st = this.seloIcp?.status();
    const cnpj = (st?.titular ?? "").replace(/\D/g, "").slice(-14);
    const cnpjFmt =
      cnpj.length === 14
        ? cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
        : "61.919.643/0001-28";
    const validade = st?.validadeAte
      ? new Date(st.validadeAte).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
      : null;
    const linhas: { text: string; size: number; bold?: boolean; color: ReturnType<typeof rgb> }[] =
      [
        { text: "Assinado digitalmente pelo CFO", size: 6.5, bold: true, color: burgundy },
        { text: `e-CNPJ ICP-Brasil · CNPJ ${cnpjFmt}`, size: 6, color: ink },
        { text: `Conferido por: ${registro.porNome} (RH)`, size: 6, bold: true, color: ink },
        { text: `Em ${formatDateTimeBr(registro.em)} (Brasília)`, size: 5.5, color: muted },
        ...(validade ? [{ text: `Certificado válido até ${validade}`, size: 5, color: muted }] : [])
      ];
    const largura = 190;
    const boxH = 62;
    for (const page of pdfDoc.getPages()) {
      const { width: pageW } = page.getSize();
      const x = pageW - 18 - largura;
      const boxBottom = 24;
      let y = boxBottom + boxH - 12;
      if (logo) {
        page.drawImage(logo, { x, y: boxBottom + boxH - logoH, width: logoW, height: logoH });
        y = boxBottom + boxH - logoH - 9;
      }
      for (const linha of linhas) {
        page.drawText(linha.text.slice(0, 60), {
          x,
          y,
          size: linha.size,
          font: linha.bold ? fontBold : font,
          color: linha.color
        });
        y -= linha.size + 2.5;
      }
    }
  }
}
