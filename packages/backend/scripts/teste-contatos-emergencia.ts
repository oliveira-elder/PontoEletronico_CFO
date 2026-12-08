/* Contatos de emergência do cadastro: validação e gravação (nome / parentesco / telefone com DDD). */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { erroContatosEmergencia, syncContatosEmergencia } from "../src/utils/cadastro-listas";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};

(async () => {
  const ok = { nome: "Diogo", parentesco: "Esposo", telefone: "61 9 8112-9319" };
  confere("exemplo do RH é aceito", erroContatosEmergencia([ok]) === null);
  confere("lista vazia é aceita", erroContatosEmergencia([]) === null);
  confere(
    "fixo com DDD (10 dígitos) é aceito",
    erroContatosEmergencia([{ ...ok, telefone: "61 3333-4444" }]) === null
  );
  confere("sem nome: recusa", /nome/.test(erroContatosEmergencia([{ ...ok, nome: " " }]) ?? ""));
  confere(
    "sem parentesco: recusa",
    /parentesco/.test(erroContatosEmergencia([{ ...ok, parentesco: "" }]) ?? "")
  );
  confere(
    "telefone sem DDD: recusa",
    /DDD/.test(erroContatosEmergencia([{ ...ok, telefone: "98112-9319" }]) ?? "")
  );
  confere(
    "aponta qual contato está errado",
    /Contato de emergência 2/.test(erroContatosEmergencia([ok, { ...ok, nome: "" }]) ?? "")
  );

  const chamadas: string[] = [];
  let gravados: any[] = [];
  const tx: any = {
    contatoEmergencia: {
      deleteMany: async () => chamadas.push("delete"),
      createMany: async (a: any) => {
        chamadas.push("create");
        gravados = a.data;
      }
    }
  };
  await syncContatosEmergencia(tx, "f1", undefined);
  confere("sem o campo no corpo: não mexe", chamadas.length === 0);
  await syncContatosEmergencia(tx, "f1", [
    ok,
    { nome: " Ana ", parentesco: "Mãe", telefone: "61 3333-4444" }
  ]);
  confere(
    "grava vários, com telefone só em dígitos e nomes aparados",
    gravados.length === 2 &&
      gravados[0].telefone === "61981129319" &&
      gravados[1].nome === "Ana" &&
      gravados.every((g) => g.funcionarioId === "f1")
  );
  chamadas.length = 0;
  await syncContatosEmergencia(tx, "f1", []);
  confere("lista vazia apaga todos", chamadas.join() === "delete");

  console.log(`falhas=${falhas}`);
  process.exit(falhas ? 1 : 0);
})();
