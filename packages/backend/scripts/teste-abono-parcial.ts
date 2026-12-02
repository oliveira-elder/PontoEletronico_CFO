/* eslint-disable @typescript-eslint/no-explicit-any */
import { AuditoriaService } from "../src/modules/auditoria/auditoria.service";
import { creditoBancoDaSolicitacao } from "../src/utils/banco-horas-liberacao";

let falhas = 0;
function ok(c: boolean, m: string) {
  console.log(`${c ? "OK  " : "FALHA"} ${m}`);
  if (!c) falhas++;
}

async function main() {
  const liberacoes: any[] = [];
  const atualizacoes: any[] = [];
  let saldo = 300;
  const svc: any = Object.create(AuditoriaService.prototype);
  svc.prisma = {
    bancoHorasLiberacao: {
      create: async ({ data }: any) => {
        const r = { id: `lib${liberacoes.length + 1}`, ...data };
        liberacoes.push(r);
        return r;
      }
    },
    solicitacao: { update: async (a: any) => atualizacoes.push(a) }
  };
  svc.getCicloBancoHoras = async () => ({ cicloInicio: "2026-07-01", hojeIso: "2026-11-18" });
  svc.calcularBancoHoras = async () => ({ saldoAtualMinutos: saldo });

  const meta = {
    periodos: [],
    abonoParcial: { minutosTotal: 240, dias: [{ data: "2026-11-25", minutos: 240 }] }
  };
  const nova = await svc.converterAbonoParcialEmCredito("sol1", "func1", meta);
  const c = creditoBancoDaSolicitacao(nova);
  ok(
    liberacoes.length === 1 && liberacoes[0].minutos === 240,
    "cria liberação de 4h debitando o saldo"
  );
  ok(liberacoes[0].cicloInicio === "2026-07-01", "liberação no ciclo atual");
  ok(
    !!c && c.minutosTotal === 240 && c.alocacao[0].liberacaoId === "lib1",
    "abono passa a consumir a liberação"
  );
  ok(
    !("abonoParcial" in nova) && nova.abonoParcialAprovado === true,
    "marca aprovado e limpa a reserva"
  );
  ok(atualizacoes.length === 1, "metadados da solicitação atualizados");

  saldo = 100;
  let erro = "";
  try {
    await svc.converterAbonoParcialEmCredito("sol2", "func1", meta);
  } catch (e) {
    erro = (e as Error).message;
  }
  ok(
    erro.includes("não cobre") && liberacoes.length === 1,
    "saldo insuficiente: recusa e não debita"
  );

  saldo = 240;
  const exato = await svc.converterAbonoParcialEmCredito("sol3", "func1", meta);
  ok(!!exato.creditoBanco && liberacoes.length === 2, "saldo exatamente igual: aprova");

  console.log(falhas ? `RESULTADO: ${falhas} falha(s)` : "RESULTADO: tudo OK");
  process.exit(falhas ? 1 : 0);
}
void main();
