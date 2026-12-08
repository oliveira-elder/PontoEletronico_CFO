/* Requerimento de contatos de emergência: o RH solicita, o funcionário responde (sem banco real). */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { GestaoService } from "../src/modules/ponto/gestao.service";
import { PontoService } from "../src/modules/ponto/ponto.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const erro = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};

(async () => {
  /* ── RH: solicitar ── */
  let categoria = "ESTAGIARIO";
  let ondeContagem: any = null;
  const upserts: any[] = [];
  const pg: any = {
    funcionario: {
      findUnique: async () => ({ categoria }),
      count: async (a: any) => ((ondeContagem = a.where), 7),
      findMany: async (a: any) => ((ondeContagem = a.where), [{ id: "a" }, { id: "b" }])
    },
    requerimentoCadastro: { upsert: (a: any) => (upserts.push(a), Promise.resolve(a)) },
    $transaction: async (ops: any[]) => Promise.all(ops)
  };
  const gestao: any = Object.create(GestaoService.prototype);
  gestao.prisma = pg;
  gestao.alvosRequerimentoCadastro = {
    ativo: true,
    categoria: { in: ["CONCURSADO", "ASSESSOR", "ALTA_ADMINISTRACAO"] }
  };
  gestao.alvosRequerimentoContatos = { ativo: true, categoria: { not: "ALTA_ADMINISTRACAO" } };

  confere(
    "estagiário pode receber o pedido de contatos",
    (await erro(() => gestao.criarRequerimentoCadastro("f1", "CONTATOS_EMERGENCIA"))) === ""
  );
  confere(
    "estagiário continua sem pedido de dependentes",
    /Efetivos e Comissionados/.test(
      await erro(() => gestao.criarRequerimentoCadastro("f1", "DEPENDENTES"))
    )
  );
  categoria = "ALTA_ADMINISTRACAO";
  confere(
    "Alta Administração não recebe pedido de contatos",
    /Alta Administração/.test(
      await erro(() => gestao.criarRequerimentoCadastro("f1", "CONTATOS_EMERGENCIA"))
    )
  );
  await gestao.contarAlvosRequerimentoCadastro("CONTATOS_EMERGENCIA");
  confere(
    '"a todos": ativos, exceto a Alta Administração',
    ondeContagem?.ativo === true && ondeContagem?.categoria?.not === "ALTA_ADMINISTRACAO"
  );
  upserts.length = 0;
  const r = await gestao.criarRequerimentoCadastroTodos("CONTATOS_EMERGENCIA");
  confere(
    '"a todos" cria um pedido por funcionário',
    r.total === 2 && upserts.every((u) => u.create.tipo === "CONTATOS_EMERGENCIA")
  );
  await gestao.contarAlvosRequerimentoCadastro("DEPENDENTES");
  confere("dependentes mantêm o público antigo", Array.isArray(ondeContagem?.categoria?.in));

  /* ── Funcionário: ver e responder ── */
  let gravados: any[] = [];
  let respondido = false;
  const pp: any = {
    requerimentoCadastro: {
      findMany: async () => [
        { tipo: "CONTATOS_EMERGENCIA", status: "PENDENTE", criadoEm: new Date() }
      ],
      findUnique: async () => ({ id: "r1", status: "PENDENTE" }),
      update: async () => ((respondido = true), {})
    },
    dependente: { findMany: async () => [] },
    formacaoAcademica: { findMany: async () => [] },
    capacitacao: { findMany: async () => [] },
    contatoEmergencia: {
      findMany: async () => [{ nome: "Diogo", parentesco: "Esposo", telefone: "61981129319" }],
      deleteMany: async () => ((gravados = []), {}),
      createMany: async (a: any) => ((gravados = a.data), {})
    },
    $transaction: async (fn: any) => fn(pp)
  };
  const ponto: any = Object.create(PontoService.prototype);
  ponto.prisma = pp;
  ponto.getFuncionario = async () => ({ id: "f1" });

  const lista = await ponto.getRequerimentosCadastro("sub");
  confere(
    "funcionário vê o pedido já com os contatos atuais",
    lista[0]?.tipo === "CONTATOS_EMERGENCIA" && lista[0].itens[0]?.parentesco === "Esposo"
  );
  confere(
    'sem contato não dá para responder (nem marcando "não possuo")',
    /ao menos um contato/.test(
      await erro(() =>
        ponto.responderRequerimentoCadastro("sub", "CONTATOS_EMERGENCIA", {
          itens: [],
          semRegistros: true
        })
      )
    )
  );
  confere(
    "telefone sem DDD é recusado",
    /telefone com DDD/.test(
      await erro(() =>
        ponto.responderRequerimentoCadastro("sub", "CONTATOS_EMERGENCIA", {
          itens: [{ nome: "Ana", parentesco: "Mãe", telefone: "98112-9319" }]
        })
      )
    )
  );
  confere("nada gravado nas recusas", !respondido);
  await ponto.responderRequerimentoCadastro("sub", "CONTATOS_EMERGENCIA", {
    itens: [
      { nome: "Diogo", parentesco: "Esposo", telefone: "61 9 8112-9319" },
      { nome: "Ana", parentesco: "Mãe", telefone: "61 3333-4444" }
    ]
  });
  confere(
    "resposta grava os contatos (telefone só com dígitos) e fecha o pedido",
    respondido &&
      gravados.length === 2 &&
      gravados[0].telefone === "61981129319" &&
      gravados[1].telefone === "6133334444"
  );

  console.log(`\nRESULTADO: ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})();
