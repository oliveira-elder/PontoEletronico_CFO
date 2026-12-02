/* Links das notificações e e-mails: cada rota deve existir no front e todo evento deve ter atalho. */
import { readFileSync } from "fs";
import { join } from "path";
import { ATALHOS_EVENTO } from "../src/modules/notificacao/atalhos-evento";
import { EVENTOS_NOTIFICACAO } from "../src/modules/notificacao/notificacao.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

const web = join(__dirname, "../../web/src");
const router = readFileSync(join(web, "app/router.tsx"), "utf8");
const rotas = new Set(
  [...router.matchAll(/path:\s*"([^"]+)"/g)]
    .map((m) => m[1])
    .filter((p) => !p.startsWith("/"))
    .map((p) => `/ponto/${p}`)
    .concat("/ponto")
);
const etapas = [
  ...(
    readFileSync(join(web, "pages/ponto/AprovacaoGestorPage.tsx"), "utf8").match(
      /ETAPAS_VALIDAS: EtapaAprovacao\[\] = \[([^\]]+)\]/
    )?.[1] ?? ""
  ).matchAll(/"([^"]+)"/g)
].map((m) => m[1]);
const abasSistema = [
  ...readFileSync(join(web, "pages/ponto/SistemaSuperAdminPage.tsx"), "utf8").matchAll(
    /params\.get\("aba"\) === "([^"]+)"/g
  )
].map((m) => m[1]);
abasSistema.push("sa");

confere("lista de etapas das Aprovações lida do front", etapas.length >= 4);

for (const [id, a] of Object.entries(ATALHOS_EVENTO)) {
  const [caminho, query] = a.path.split("?");
  confere(`${id}: rota ${caminho} existe`, rotas.has(caminho));
  if (query) {
    const p = new URLSearchParams(query);
    if (p.get("etapa"))
      confere(`${id}: etapa "${p.get("etapa")}" existe`, etapas.includes(p.get("etapa")!));
    if (p.get("aba"))
      confere(`${id}: aba "${p.get("aba")}" existe`, abasSistema.includes(p.get("aba")!));
  }
  const velho =
    /Minhas solicitações|Pendências do|Rodadas de férias|Funcionário →|Gestão de Funcionários/.test(
      a.caminho + a.label
    );
  confere(`${id}: sem nomes de menu antigos`, !velho);
}

for (const e of EVENTOS_NOTIFICACAO) {
  confere(`${e.id}: tem atalho`, !!ATALHOS_EVENTO[e.id]);
}

console.log(`falhas=${falhas}`);
process.exit(falhas ? 1 : 0);
