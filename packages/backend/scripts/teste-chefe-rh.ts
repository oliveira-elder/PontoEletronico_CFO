/* Papel CHEFE_RH: só para quem é chefe E está na gerência de RH. Banco simulado. */
import { AuthService } from "../src/modules/auth/auth.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const papeis = async (isManager: boolean, gerencia: { nome: string; sigla: string }) => {
  const prisma = {
    user: {
      findUnique: async () => ({
        id: "u",
        email: "x@x",
        emailReal: null,
        superAdminConcessao: null,
        funcionario: { id: "f", isManager, section: null, gerencia, supervisionadosEstagio: [] },
        gerenciasGeridas: []
      })
    }
  };
  const s = new AuthService(prisma as never);
  const r = await s.enrichRoles({
    sub: "s",
    username: "pessoa.teste",
    roles: ["funcionario"],
    groups: [],
    isSuperAdmin: false
  });
  return r.roles;
};
const RH = { nome: "Departamento de Gestao de Pessoas", sigla: "DGP" };
const TI = { nome: "Departamento de TI", sigla: "DTI" };
(async () => {
  const chefeRh = await papeis(true, RH);
  confere("gerência do print é reconhecida como RH", chefeRh.includes("RH_AUDITORIA"));
  confere("chefe do RH recebe CHEFE_RH", chefeRh.includes("CHEFE_RH"));
  confere("RH que não é chefe não recebe", !(await papeis(false, RH)).includes("CHEFE_RH"));
  confere("chefe de outra gerência não recebe", !(await papeis(true, TI)).includes("CHEFE_RH"));
  confere(
    "chefe do RH não vira administrador do ponto",
    !chefeRh.includes("ponto-admin") && !chefeRh.includes("PONTO_ADMIN")
  );
  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
