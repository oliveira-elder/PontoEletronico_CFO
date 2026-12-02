/* A credencial de serviço recusada não pode ser repetida (bloquearia a conta no SSO/AD). Sem rede. */
import axios from "axios";
import { KeycloakAdminService } from "../src/modules/admin/keycloak-admin.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

const cfg = {
  get: (k: string, padrao = "") =>
    ({ KEYCLOAK_ADMIN_USER: "svc", KEYCLOAK_ADMIN_PASSWORD: "ficticia" })[k] ?? padrao
};
const novo = () => new KeycloakAdminService(cfg as never);

async function principal() {
  let chamadas = 0;
  let resposta: () => Promise<unknown> = () => Promise.reject({ response: { status: 401 } });
  (axios as unknown as { post: unknown }).post = () => {
    chamadas++;
    return resposta();
  };

  let s = novo();
  const juntas = await Promise.all([1, 2, 3].map(() => s.resolveAdminToken("usuario")));
  confere(
    "recusada: usa o token do usuário",
    juntas.every((t) => t === "usuario")
  );
  confere("chamadas simultâneas: uma só rodada (2 realms)", chamadas === 2);
  await s.resolveAdminToken("usuario");
  await s.resolveAdminToken("");
  confere("depois de recusada, não tenta de novo", chamadas === 2);

  chamadas = 0;
  resposta = () => Promise.reject(new Error("rede"));
  s = novo();
  await s.resolveAdminToken("u");
  await s.resolveAdminToken("u");
  confere("falha de rede não suspende", chamadas === 4);

  chamadas = 0;
  resposta = () => Promise.resolve({ data: { access_token: "servico", expires_in: 300 } });
  s = novo();
  const a = await s.resolveAdminToken("u");
  const b = await s.resolveAdminToken("u");
  confere(
    "aceita: token de serviço em cache",
    a === "servico" && b === "servico" && chamadas === 1
  );

  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
}
void principal();
