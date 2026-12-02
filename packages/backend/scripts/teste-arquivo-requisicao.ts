/** Anexos das requisições do RH. npx ts-node -P tsconfig.json --transpile-only scripts/teste-arquivo-requisicao.ts */
import { lerArquivoRequisicao } from "../src/utils/arquivo-requisicao";

let falhas = 0;
const ok = (r: string, c: boolean) => {
  console.log(`${c ? "OK   " : "FALHA"} ${r}`);
  if (!c) falhas++;
};
const b64 = (conteudo: number[] | string, tipo = "application/octet-stream") =>
  `data:${tipo};base64,${Buffer.from(conteudo as never).toString("base64")}`;
const ZIP = [0x50, 0x4b, 0x03, 0x04, 1, 2, 3];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 1];
const ext = (dados: string, nome?: string) => lerArquivoRequisicao(dados, nome)?.ext ?? null;

for (const e of ["docx", "xlsx", "pptx", "odt", "ods", "odp"]) {
  ok(`aceita .${e}`, ext(b64(ZIP), `a.${e}`) === e);
}
for (const e of ["doc", "xls", "ppt"]) ok(`aceita .${e}`, ext(b64(OLE), `a.${e}`) === e);
ok(
  "aceita PDF e PNG",
  ext(b64("%PDF-1.4"), "a.PDF") === "pdf" && ext(b64([0x89, 0x50, 0x4e, 0x47]), "a.png") === "png"
);
ok(
  "aceita CSV e TXT",
  ext(b64("a;b\n1;2"), "a.csv") === "csv" && ext(b64("olá"), "a.txt") === "txt"
);
ok("aceita RTF", ext(b64("{\\rtf1 x}"), "a.rtf") === "rtf");
ok(
  "sem nome usa o tipo do data URL",
  ext(b64(ZIP, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) === "xlsx"
);
ok("sem nome, PDF continua", ext(b64("%PDF-1.4", "application/pdf")) === "pdf");
for (const e of ["exe", "html", "svg", "js", "docm", "xlsm", "zip"]) {
  ok(`recusa .${e}`, ext(b64(ZIP), `a.${e}`) === null);
}
ok(
  "recusa conteúdo que não combina",
  ext(b64("MZ..."), "a.docx") === null && ext(b64(ZIP), "a.pdf") === null
);
ok("recusa HTML disfarçado de txt", ext(b64("<html><script>x</script>"), "a.txt") === null);
ok("recusa extensão herdada do protótipo", ext(b64(ZIP), "a.constructor") === null);
console.log(falhas ? `falhas=${falhas}` : "falhas=0");
process.exit(falhas ? 1 : 0);
