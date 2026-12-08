import { Module } from "@nestjs/common";
import { AuditoriaController } from "./auditoria.controller";
import { AuditoriaService } from "./auditoria.service";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { DocumentoService } from "../ponto/documento.service";
import { PontoModule } from "../ponto/ponto.module";
import { NotificacaoModule } from "../notificacao/notificacao.module";
import { SeloIcpModule } from "../selo-icp/selo-icp.module";

@Module({
  imports: [PrismaModule, AuthModule, PontoModule, NotificacaoModule, SeloIcpModule],
  controllers: [AuditoriaController],
  /* DocumentoService local precisa do SeloIcpService (registro final com e-CNPJ). */
  providers: [AuditoriaService, DocumentoService],
  exports: [AuditoriaService]
})
export class AuditoriaModule {}
