/** Listas das abas da Auditoria não mostram desativados (nem sem matrícula, na Saúde Ocupacional). npx ts-node -P tsconfig.json --transpile-only scripts/teste-listas-sem-desativados.ts */
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";
import { AssinaturaService } from "../src/modules/assinatura/assinatura.service";
import { SaudeOcupacionalService } from "../src/modules/saude-ocupacional/saude-ocupacional.service";
let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
type W = Record<string, unknown>;
const wheres: Record<string, W> = {};
const captura =
  (nome: string, resultado: unknown = []) =>
  async (a?: { where?: W }) => {
    wheres[nome] = a?.where ?? {};
    return resultado;
  };
const prisma = {
  funcionario: { findMany: captura("funcionario"), count: async () => 0 },
  registroPonto: { findMany: captura("registro"), count: async () => 0 },
  solicitacao: { findMany: captura("solicitacao"), count: async () => 0 },
  afastamento: { findMany: captura("afastamento"), count: async () => 0 },
  periodoPonto: { findMany: captura("periodo"), count: async () => 0 },
  assinaturaQuadro: { findMany: captura("assinatura"), count: async () => 0 },
  exameOcupacional: { findMany: captura("exame") },
  configuracaoSistema: { findUnique: async () => null },
  user: { findMany: async () => [] }
};
const dentro = (w: W | undefined, k: string) => (w?.[k] ?? {}) as W;
(async () => {
  const aud = Object.create(AuditoriaService.prototype) as Record<string, unknown> &
    AuditoriaService;
  (aud as unknown as Record<string, unknown>).prisma = prisma;
  (aud as unknown as Record<string, unknown>).solicitacaoFuncionarioInclude = {};
  (aud as unknown as Record<string, unknown>).enriquecerSolicitacoesComGestor = async (
    r: unknown[]
  ) => r;
  (aud as unknown as Record<string, unknown>).startOfDay = (d: Date) => d;
  (aud as unknown as Record<string, unknown>).endOfDay = (d: Date) => d;

  /* Funcionários: mesmo pedindo "inativos", só ativos */
  await aud.getFuncionarios({ ativo: false }).catch(() => undefined);
  ok(
    "Funcionários: ignora o pedido de inativos e filtra ativo=true",
    wheres.funcionario?.ativo === true
  );

  await aud.getRegistros({});
  ok("Registros: só de funcionários ativos", dentro(wheres.registro, "funcionario").ativo === true);
  await aud.getRegistros({ funcionarioId: "f1" });
  ok(
    "Registros de um funcionário específico (detalhe) não são filtrados",
    dentro(wheres.registro, "funcionario").ativo === undefined
  );
  await aud.getRegistros({ gerenciaId: "g1" });
  ok(
    "Registros: filtro de gerência continua junto com ativos",
    dentro(wheres.registro, "funcionario").gerenciaId === "g1" &&
      dentro(wheres.registro, "funcionario").ativo === true
  );

  await aud.getSolicitacoes({});
  ok(
    "Solicitações: só de funcionários ativos",
    dentro(wheres.solicitacao, "funcionario").ativo === true
  );
  await aud.getSolicitacoes({ funcionarioId: "f1" });
  ok(
    "Solicitações de um funcionário específico (detalhe) não são filtradas",
    dentro(wheres.solicitacao, "funcionario").ativo === undefined
  );

  await aud.getAfastamentos({});
  ok(
    "Afastamentos (legado): só de funcionários ativos",
    dentro(wheres.afastamento, "funcionario").ativo === true
  );

  await aud.getPeriodos({}).catch(() => undefined);
  ok(
    "Banco de horas/períodos: só de funcionários ativos",
    dentro(wheres.periodo, "funcionario").ativo === true
  );

  const assin = Object.create(AssinaturaService.prototype) as AssinaturaService;
  (assin as unknown as Record<string, unknown>).prisma = prisma;
  await assin.getAssinaturasRH({}).catch(() => undefined);
  ok(
    "Validações: só de funcionários ativos",
    dentro(dentro(wheres.assinatura, "periodo"), "funcionario").ativo === true
  );
  await assin.getAssinaturasRH({ funcionarioId: "f1" }).catch(() => undefined);
  ok(
    "Validações de um funcionário específico não são filtradas",
    dentro(dentro(wheres.assinatura, "periodo"), "funcionario").ativo === undefined
  );

  const saude = Object.create(SaudeOcupacionalService.prototype) as SaudeOcupacionalService;
  (saude as unknown as Record<string, unknown>).prisma = prisma;
  (saude as unknown as Record<string, unknown>).getConfig = async () => ({
    periodicidadeMeses: 12,
    avisarDias: 30
  });
  await saude.painel({}).catch(() => undefined);
  ok(
    "Saúde Ocupacional: só ativos, com matrícula e sem estagiários",
    wheres.funcionario?.ativo === true &&
      JSON.stringify(wheres.funcionario?.matricula) === '{"not":null}' &&
      JSON.stringify(wheres.funcionario?.categoria) === '{"not":"ESTAGIARIO"}'
  );
  console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
  process.exit(falhas ? 1 : 0);
})();
