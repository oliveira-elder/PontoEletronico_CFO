/* Correção de ponto lançada pelo RH: quem lançou não decide sobre ela. Funções puras, sem banco. */
import { correcaoLancadaPor } from "../src/modules/auditoria/auditoria.service";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const ana = { id: "u1", name: "Ana" };
const bia = { id: "u2", name: "Bia" };

confere(
  "pelo id: quem lançou",
  correcaoLancadaPor({ criadoPeloRH: true, criadoPorUserId: "u1", criadoPorNome: "Ana" }, ana)
);
confere(
  "pelo id: outra pessoa pode",
  !correcaoLancadaPor({ criadoPeloRH: true, criadoPorUserId: "u1", criadoPorNome: "Ana" }, bia)
);
confere(
  "com id gravado, o nome é ignorado",
  !correcaoLancadaPor({ criadoPeloRH: true, criadoPorUserId: "u2", criadoPorNome: "Ana" }, ana)
);
confere(
  "pedido antigo (só nome): quem lançou",
  correcaoLancadaPor({ criadoPeloRH: true, criadoPorNome: "Ana" }, ana)
);
confere(
  "pedido antigo (só nome): outra pessoa pode",
  !correcaoLancadaPor({ criadoPeloRH: true, criadoPorNome: "Ana" }, bia)
);
confere("pedido do funcionário não é afetado", !correcaoLancadaPor({ correcoesDia: [] }, ana));
confere(
  "sem metadados / sem usuário",
  !correcaoLancadaPor(null, ana) &&
    !correcaoLancadaPor({ criadoPeloRH: true, criadoPorUserId: "u1" }, null)
);

console.log(`falhas=${falhas}`);
process.exit(falhas ? 1 : 0);
