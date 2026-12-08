import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Query,
  Req,
  Res,
  UseGuards
} from "@nestjs/common";
import { Response } from "express";
import { existsSync } from "fs";
import { readFile } from "fs/promises";
import { basename } from "path";
import { AuthGuard } from "@nestjs/passport";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { exigirRecursoRh } from "../auth/permissao-rh.guard";
import { PrismaService } from "../../prisma/prisma.service";
import { caminhoDocumentoUpload } from "../../utils/documentos-emitidos";
import { contentDispositionAnexo } from "../../utils/nome-arquivo";
import {
  assinaturaValida,
  ehDocumentoAssinado,
  ehDocumentoSelado,
  lerLinkUpload
} from "../../utils/uploads-assinados";

const PAPEIS_RH = ["RH_AUDITORIA", "ponto-admin", "PONTO_ADMIN"];

interface ReqUsuario {
  user: { sub: string; roles: string[]; isSuperAdmin?: boolean };
}

/**
 * Documentos assinados no sistema (férias e atestado): durante o fluxo só são VISTOS, no
 * visualizador protegido e com login; o download fica com o RH e só do documento final
 * (férias registradas com e-CNPJ; atestado aprovado). Cada acesso fica no log de auditoria.
 */
@Controller("documentos")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class DocumentosArquivoController {
  constructor(private readonly prisma: PrismaService) {}

  /** Lê e confere o link /uploads emitido pela API (assinatura e validade). */
  private conferirLink(url: unknown) {
    const link = typeof url === "string" ? lerLinkUpload(url) : null;
    if (!link || !ehDocumentoAssinado(link.caminho)) {
      throw new BadRequestException("Link de documento inválido.");
    }
    if (!assinaturaValida(link.caminho, link.e, link.s, Date.now(), link.modo)) {
      throw new ForbiddenException("Link de documento inválido ou expirado. Recarregue a página.");
    }
    const arquivo = caminhoDocumentoUpload(link.caminho);
    if (!existsSync(arquivo)) throw new NotFoundException("Documento não encontrado.");
    return { caminho: link.caminho, arquivo };
  }

  @Get("visualizar")
  async visualizar(@Query("url") url: string, @Res() res: Response) {
    const { arquivo } = this.conferirLink(url);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(await readFile(arquivo));
  }

  @Get("baixar")
  @Roles(...PAPEIS_RH)
  async baixar(@Query("url") url: string, @Req() req: ReqUsuario, @Res() res: Response) {
    const { caminho, arquivo } = this.conferirLink(url);
    if (caminho.includes("/folhas-ferias/")) {
      if (!ehDocumentoSelado(caminho)) {
        throw new ForbiddenException(
          "O documento de férias só pode ser baixado depois de registrado com e-CNPJ pelo RH."
        );
      }
      await exigirRecursoRh(this.prisma, req.user, PAPEIS_RH, "auditoria.funcionarios.ferias");
    } else {
      /* Atestado com ciência: só depois de aprovado (fim do fluxo). */
      const [, , , funcionarioId, nome] = caminho.split("/");
      const sol = await this.prisma.solicitacao.findUnique({
        where: { id: nome.replace(/\.pdf$/i, "") },
        select: { funcionarioId: true, tipo: true, status: true }
      });
      if (!sol || sol.funcionarioId !== funcionarioId || sol.status !== "APROVADA") {
        throw new ForbiddenException("O documento só pode ser baixado depois de aprovado.");
      }
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", contentDispositionAnexo(basename(arquivo)));
    res.setHeader("Cache-Control", "private, no-store");
    res.send(await readFile(arquivo));
  }
}
