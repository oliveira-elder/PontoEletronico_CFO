/* Folha CONCLUÍDA não é regerada: o PDF assinado fica como está, mesmo com dados ou layout novos. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { mkdtempSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { AssinaturaService } from "../src/modules/assinatura/assinatura.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const dir = mkdtempSync(join(tmpdir(), "folha-"));
writeFileSync(join(dir, "assinada.pdf"), "PDF-ASSINADO");
const caso = async (status: string, arquivo: string | null) => {
  let regerou = false;
  const s: any = Object.create(AssinaturaService.prototype);
  Object.defineProperty(s, "dirPdfFinal", { value: dir });
  s.prisma = {
    assinaturaQuadro: {
      findUnique: async () => ({
        id: "a1",
        status,
        pdfFinalUrl: arquivo,
        pdfFinalSha256: "x",
        pdfFingerprint: "antiga",
        pdfHistorico: [],
        seladoEm: null,
        criadoEm: new Date()
      })
    }
  };
  s.montarEntradaPdfQuadro = async () => {
    regerou = true;
    throw new Error("regerou");
  };
  const r = await s
    .congelarPdfFinal("a1")
    .then((b: Buffer) => b.toString())
    .catch(() => null);
  return { r, regerou };
};
(async () => {
  const c = await caso("CONCLUIDA", "assinada.pdf");
  confere("concluída: devolve o PDF assinado, sem regerar", c.r === "PDF-ASSINADO" && !c.regerou);
  const sem = await caso("CONCLUIDA", null);
  confere("concluída sem arquivo: gera de novo (único caso)", sem.regerou);
  const pend = await caso("PENDENTE_GESTOR", "assinada.pdf");
  confere("não concluída: continua acompanhando os dados", pend.regerou);
  rmSync(dir, { recursive: true, force: true });
  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
