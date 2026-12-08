import { Module } from "@nestjs/common";
import { HttpModule } from "@nestjs/axios";
import { PontoController } from "./ponto.controller";
import { PontoService } from "./ponto.service";
import { ConfigController } from "./config.controller";
import { ConfigBrandingController } from "./config-branding.controller";
import { ConfigService } from "./config.service";
import { GestaoController } from "./gestao.controller";
import { DocumentosArquivoController } from "./documentos-arquivo.controller";
import { GestaoService } from "./gestao.service";
import { FotoService } from "./foto.service";
import { SeloIcpModule } from "../selo-icp/selo-icp.module";
import { DocumentoService } from "./documento.service";
import { FeriadosService } from "./feriados.service";
import { FeriadoConfigService } from "./feriado-config.service";
import { ConfigSolicitacoesService } from "./config-solicitacoes.service";
import { PrismaModule } from "../../prisma/prisma.module";
import { ApiServidoraModule } from "../api-servidora/api-servidora.module";
import { NotificacaoModule } from "../notificacao/notificacao.module";

@Module({
  imports: [PrismaModule, HttpModule, ApiServidoraModule, NotificacaoModule, SeloIcpModule],
  controllers: [
    PontoController,
    ConfigController,
    ConfigBrandingController,
    GestaoController,
    DocumentosArquivoController
  ],
  providers: [
    PontoService,
    ConfigService,
    GestaoService,
    FotoService,
    DocumentoService,
    FeriadosService,
    FeriadoConfigService,
    ConfigSolicitacoesService
  ],
  exports: [PontoService, ConfigSolicitacoesService, FeriadosService, FeriadoConfigService]
})
export class PontoModule {}
