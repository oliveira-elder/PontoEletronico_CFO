/* Alerta de banco de horas vencendo: só com saldo positivo e zeragem futura dentro da janela. */
import { diasParaZeragemComSaldo } from "../src/utils/banco-horas-alerta";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
const hoje = "2026-12-01";

confere(
  "zeragem em 30 dias, saldo positivo: avisa",
  diasParaZeragemComSaldo(402, "2026-12-31", hoje) === 30
);
confere("zeragem em 31 dias: avisa", diasParaZeragemComSaldo(10, "2027-01-01", hoje) === 31);
confere("zeragem em 32 dias: ainda não", diasParaZeragemComSaldo(10, "2027-01-02", hoje) === null);
confere("saldo zero: não avisa", diasParaZeragemComSaldo(0, "2026-12-10", hoje) === null);
confere("saldo negativo: não avisa", diasParaZeragemComSaldo(-60, "2026-12-10", hoje) === null);
confere(
  "zeragem já passada (30/09/2026): não avisa",
  diasParaZeragemComSaldo(402, "2026-09-30", hoje) === null
);
confere("zeragem hoje: não avisa", diasParaZeragemComSaldo(402, hoje, hoje) === null);
confere("sem zeragem definida: não avisa", diasParaZeragemComSaldo(402, null, hoje) === null);

console.log(`falhas=${falhas}`);
process.exit(falhas ? 1 : 0);
