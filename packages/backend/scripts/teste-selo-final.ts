/* e-CNPJ só no fim do fluxo (aceite do RH) e documentos assinados só visualizados; download só do RH. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import "reflect-metadata";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { PDFDocument } from "pdf-lib";
import { DocumentoService } from "../src/modules/ponto/documento.service";
import {
  AuditoriaService,
  pendenciaRegistroEcnpj
} from "../src/modules/auditoria/auditoria.service";
import { DocumentosArquivoController } from "../src/modules/ponto/documentos-arquivo.controller";
import { ROLES_KEY } from "../src/modules/auth/roles.decorator";
import {
  assinarSeUpload,
  assinaturaValida,
  ehDocumentoAssinado,
  ehDocumentoSelado,
  lerLinkUpload,
  removerAssinatura
} from "../src/utils/uploads-assinados";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const erro = (p: Promise<unknown>) =>
  p.then(
    () => "",
    (e: Error) => e.message ?? String(e)
  );

const raiz = mkdtempSync(join(tmpdir(), "selo-final-"));
process.env.UPLOAD_DIR = raiz;
const docs = join(raiz, "documentos");
mkdirSync(join(docs, "folhas-ferias"), { recursive: true });
mkdirSync(join(docs, "func1"), { recursive: true });

const origem = { ipReal: "10.0.0.1", ipGateway: null, userAgent: "Mozilla/5.0 Chrome/120" };

(async () => {
  const pdf = await (async () => {
    const d = await PDFDocument.create();
    d.addPage([300, 300]);
    return Buffer.from(await d.save());
  })();
  writeFileSync(join(docs, "folhas-ferias", "s1-1-AVISO-1.pdf"), pdf);
  writeFileSync(join(docs, "func1", "sol1.pdf"), pdf);

  /* 1. Assinar não aplica o e-CNPJ. */
  let chamadasSelo = 0;
  let selaOk = true;
  const selo: any = {
    status: () => ({
      titular: "CONSELHO FEDERAL DE ODONTOLOGIA:61919643000128",
      validadeAte: "2027-12-03T23:59:59Z"
    }),
    selarPdf: async (b: Buffer) => {
      chamadasSelo++;
      return selaOk
        ? { pdf: Buffer.concat([b, Buffer.from("SELO")]), selado: true }
        : { pdf: b, selado: false, motivo: "Selo não configurado." };
    }
  };
  const docSvc = new DocumentoService(selo);
  const urlAss = await docSvc.assinarDocumentoFerias({
    documentoUrl: "/uploads/documentos/folhas-ferias/s1-1-AVISO-1.pdf",
    solicitacaoId: "s1",
    ordem: 1,
    assinatura: { gestorNome: "Fulana", assinadoEm: new Date(), ...origem }
  });
  confere("férias: assinatura do funcionário não chama o e-CNPJ", chamadasSelo === 0);
  await docSvc.assinarAtestadoCienciaGestor({
    documentoUrl: "/uploads/documentos/func1/sol1.pdf",
    funcionarioId: "func1",
    solicitacaoId: "sol1",
    assinatura: { gestorNome: "Chefe", assinadoEm: new Date(), ...origem }
  });
  confere("atestado: ciência do chefe não chama o e-CNPJ", chamadasSelo === 0);

  /* 2. Registro final: falha sem certificado, sem gravar nada. */
  selaOk = false;
  const antes = readdirSync(join(docs, "folhas-ferias")).length;
  const e1 = await erro(
    docSvc.selarDocumentoFinal({
      url: urlAss,
      motivo: "teste",
      registro: { porNome: "RH", em: new Date() }
    })
  );
  confere(
    "sem certificado: registro falha e nada é gravado",
    /e-CNPJ/.test(e1) && readdirSync(join(docs, "folhas-ferias")).length === antes
  );
  confere(
    "sem serviço de selo: registro falha",
    /não configurado/.test(
      await erro(
        new DocumentoService().selarDocumentoFinal({
          url: urlAss,
          motivo: "x",
          registro: { porNome: "RH", em: new Date() }
        })
      )
    )
  );
  confere(
    "só a cópia assinada de férias pode ser registrada",
    /cópia assinada/.test(
      await erro(
        docSvc.selarDocumentoFinal({
          url: "/uploads/documentos/func1/sol1.pdf",
          motivo: "x",
          registro: { porNome: "RH", em: new Date() }
        })
      )
    )
  );
  selaOk = true;
  const urlSel = await docSvc.selarDocumentoFinal({
    url: urlAss,
    motivo: "teste",
    registro: { porNome: "RH", em: new Date() }
  });
  confere(
    "com certificado: grava -selado- e mantém a cópia assinada",
    /-selado-\d+\.pdf$/.test(urlSel) &&
      existsSync(join(docs, urlSel.replace("/uploads/documentos/", ""))) &&
      existsSync(join(docs, urlAss.replace("/uploads/documentos/", "")))
  );

  /* 3. Regras do aceite do RH. */
  const av = { tipo: "AVISO", url: "a", urlAssinado: urlAss };
  const re = { tipo: "RECIBO", url: "r", urlAssinado: urlAss };
  confere("pendência: tudo assinado → pode registrar", pendenciaRegistroEcnpj([av, re]) === null);
  confere("pendência: sem documento", !!pendenciaRegistroEcnpj([]));
  confere("pendência: falta o Recibo", !!pendenciaRegistroEcnpj([av]));
  confere(
    "pendência: Recibo não assinado",
    /assinar/.test(pendenciaRegistroEcnpj([av, { tipo: "RECIBO", url: "r" }]) ?? "")
  );
  confere(
    "pendência: documento rejeitado",
    /rejeitado/.test(
      pendenciaRegistroEcnpj([av, { tipo: "RECIBO", url: "r", rejeicao: { j: 1 } }]) ?? ""
    )
  );
  confere(
    "pendência: já registrado",
    /já foram registrados/.test(
      pendenciaRegistroEcnpj([
        { ...av, urlSelado: "x", registroEcnpj: { seloVisivel: true } },
        { ...re, urlSelado: "y", registroEcnpj: { seloVisivel: true } }
      ]) ?? ""
    )
  );
  confere(
    "registro antigo sem selo visível: pode refazer",
    pendenciaRegistroEcnpj([
      { ...av, urlSelado: "x" },
      { ...re, urlSelado: "y" }
    ]) === null
  );

  /* Serviço do RH com banco simulado (nada é gravado em banco real). */
  const montar = (sol: any, rhUserId = "rh1") => {
    const svc: any = Object.create(AuditoriaService.prototype);
    const gravado: any[] = [];
    svc.prisma = {
      solicitacao: {
        findUniqueOrThrow: async () => sol,
        update: async (a: any) => {
          gravado.push(a.data);
          return { ...sol, ...a.data };
        }
      },
      user: { findFirst: async () => ({ id: rhUserId, name: "RH Teste" }) },
      funcionario: { findUnique: async () => ({ userId: "func-user" }) },
      documentoEmitido: { createMany: async () => ({ count: 1 }) }
    };
    let notificado = 0;
    svc.notificacaoService = {
      getFuncionarioDestinatario: async () => ({ id: "d" }),
      dispararEvento: async () => {
        notificado++;
      }
    };
    svc.logger = { error: () => {}, log: () => {} };
    svc.documentoService = docSvc;
    return { svc, gravado, notificado: () => notificado };
  };
  const solBase = {
    id: "s1",
    funcionarioId: "f1",
    tipo: "FERIAS",
    status: "APROVADA",
    metadados: { documentosFerias: [av, re] }
  };
  {
    const { svc, gravado } = montar(solBase, "func-user");
    const e = await erro(svc.rhRegistrarDocumentosFeriasEcnpj("s1", 1, "sub"));
    confere("RH não registra as próprias férias", /próprias férias/.test(e) && !gravado.length);
  }
  {
    const { svc, gravado } = montar({ ...solBase, status: "AGUARDANDO_RH" });
    const e = await erro(svc.rhRegistrarDocumentosFeriasEcnpj("s1", 1, "sub"));
    confere("férias não aprovadas: recusa", /aprovadas/.test(e) && !gravado.length);
  }
  {
    const { svc, gravado } = montar({
      ...solBase,
      metadados: { documentosFerias: [av, { tipo: "RECIBO", url: "r" }] }
    });
    const e = await erro(svc.rhRegistrarDocumentosFeriasEcnpj("s1", 1, "sub"));
    confere("período incompleto: recusa", /assinar/.test(e) && !gravado.length);
  }
  {
    selaOk = false;
    const { svc, gravado } = montar(solBase);
    const e = await erro(svc.rhRegistrarDocumentosFeriasEcnpj("s1", 1, "sub"));
    confere("sem certificado: nada é marcado", /e-CNPJ/.test(e) && !gravado.length);
    selaOk = true;
  }
  {
    const { svc, gravado, notificado } = montar(solBase);
    await svc.rhRegistrarDocumentosFeriasEcnpj("s1", 1, "sub");
    await new Promise((r) => setTimeout(r, 20));
    const d = gravado[0]?.metadados?.documentosFerias ?? [];
    confere(
      "1º período: cada documento recebe urlSelado e registroEcnpj",
      d.length === 2 &&
        d.every(
          (x: any) =>
            /-selado-/.test(x.urlSelado) &&
            x.registroEcnpj?.porNome === "RH Teste" &&
            x.registroEcnpj?.seloVisivel === true
        )
    );
    confere("funcionário é avisado", notificado() === 1);
  }
  {
    const { svc, gravado } = montar({
      ...solBase,
      metadados: {
        documentosFerias: [],
        rodadasFerias: { "2": { ordem: 2, inicio: "x", fim: "y", documentos: [av, re] } }
      }
    });
    await svc.rhRegistrarDocumentosFeriasEcnpj("s1", 2, "sub");
    const r = gravado[0]?.metadados?.rodadasFerias?.["2"];
    confere(
      "2º período: registra os documentos da rodada",
      r?.ordem === 2 && r.documentos.every((x: any) => !!x.urlSelado)
    );
  }

  /* 4. Links: documento assinado só para visualização. */
  const linkAss = assinarSeUpload(urlAss);
  const linkSel = assinarSeUpload(urlSel);
  const linkAtest = assinarSeUpload("/uploads/documentos/func1/sol1.pdf");
  const linkFoto = assinarSeUpload("/uploads/fotos/x.jpg");
  confere(
    "assinado, selado e atestado: link só de visualização",
    [linkAss, linkSel, linkAtest].every((l) => l.endsWith("&m=v"))
  );
  confere("outros arquivos: link normal", !linkFoto.includes("m=v"));
  confere(
    "original do RH, guia médica e retorno não são documento assinado",
    !ehDocumentoAssinado("/uploads/documentos/folhas-ferias/s1-1-AVISO-1.pdf") &&
      !ehDocumentoAssinado("/uploads/documentos/guias-medicas/sol1.pdf") &&
      !ehDocumentoAssinado("/uploads/documentos/func1/sol1-retorno.pdf")
  );
  confere("selado reconhecido", ehDocumentoSelado(urlSel) && !ehDocumentoSelado(urlAss));
  const l = lerLinkUpload(linkAss)!;
  confere(
    "assinatura do modo v confere só como modo v",
    assinaturaValida(l.caminho, l.e, l.s, Date.now(), "v") &&
      !assinaturaValida(l.caminho, l.e, l.s, Date.now(), "")
  );
  confere(
    "assinatura adulterada: recusada",
    !assinaturaValida(
      l.caminho,
      l.e,
      l.s.replace(/^./, (c) => (c === "a" ? "b" : "a")),
      Date.now(),
      "v"
    )
  );
  confere("removerAssinatura limpa o modo v", removerAssinatura(linkAss) === urlAss);
  confere(
    "caminho com .. é recusado",
    lerLinkUpload("/uploads/../x.pdf?e=1&s=" + "a".repeat(40)) === null
  );

  /* 5. Download: só RH e só documento final. */
  const roles = Reflect.getMetadata(ROLES_KEY, DocumentosArquivoController.prototype.baixar);
  confere(
    "baixar exige papel de RH; visualizar não",
    Array.isArray(roles) &&
      roles.includes("RH_AUDITORIA") &&
      !Reflect.getMetadata(ROLES_KEY, DocumentosArquivoController.prototype.visualizar)
  );
  let statusAtestado = "PENDENTE";
  const ctrl = new DocumentosArquivoController({
    funcionario: { findFirst: async () => ({ categoria: "EFETIVO" }) },
    solicitacao: {
      findUnique: async () => ({ funcionarioId: "func1", tipo: "ATESTADO", status: statusAtestado })
    }
  } as any);
  const res: any = { setHeader: () => {}, send: () => (res.enviado = true) };
  const rh = { user: { sub: "x", roles: ["ponto-admin"] } };
  confere(
    "férias só assinada: download recusado",
    /registrado com e-CNPJ/.test(await erro(ctrl.baixar(linkAss, rh, res)))
  );
  confere(
    "atestado em andamento: download recusado",
    /depois de aprovado/.test(await erro(ctrl.baixar(linkAtest, rh, res)))
  );
  statusAtestado = "APROVADA";
  res.enviado = false;
  await ctrl.baixar(linkAtest, rh, res);
  confere("atestado aprovado: RH baixa", res.enviado === true);
  res.enviado = false;
  await ctrl.baixar(linkSel, rh, res);
  confere("férias registradas com e-CNPJ: RH baixa", res.enviado === true);
  confere(
    "link de arquivo comum não passa pelo visualizador",
    /inválido/.test(await erro(ctrl.visualizar(linkFoto, res)))
  );
  res.enviado = false;
  await ctrl.visualizar(linkAss, res);
  confere("visualizar documento assinado (com login) funciona", res.enviado === true);

  rmSync(raiz, { recursive: true, force: true });
  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
