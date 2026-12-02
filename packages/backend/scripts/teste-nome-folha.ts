/* Nome do arquivo e destaque do período na folha de ponto; padrão de segurança presente. Sem banco. */
import { nomeArquivoFolha } from "../src/utils/nome-arquivo";
import {
  buildFundoSeguranca,
  buildQuadroPdfDocDefinition
} from "../src/modules/assinatura/quadro-registro-pdf.builder";

let falhas = 0;
const confere = (nome: string, ok: boolean) => {
  if (!ok) falhas++;
  console.log(`${ok ? "ok   " : "FALHA"} ${nome}`);
};
confere(
  "nome_sobrenome_mes_ano",
  nomeArquivoFolha("Edna Modrach", 11, 2026) === "edna_modrach_novembro_2026.pdf"
);
confere(
  "usa o 1º e o último nome",
  nomeArquivoFolha("Ana de Souza Lima", 3, 2026) === "ana_lima_março_2026.pdf"
);
confere("um só nome", nomeArquivoFolha("Ana", 1, 2027) === "ana_janeiro_2027.pdf");
confere("sem nome", nomeArquivoFolha(null, 1, 2027) === "folha_de_ponto_janeiro_2027.pdf");
confere(
  "rascunho",
  nomeArquivoFolha("Edna Modrach", 12, 2026, { rascunho: true }) ===
    "edna_modrach_dezembro_2026_rascunho.pdf"
);

const doc = buildQuadroPdfDocDefinition({
  mes: 11,
  ano: 2026,
  logoBase64: null,
  certificadoBase64: null,
  funcionario: {
    matricula: "1",
    cpf: null,
    cargo: null,
    section: null,
    categoria: "CONCURSADO",
    jornadaHorasDia: 7,
    user: { name: "Edna Modrach" },
    gerencia: null
  },
  assinatura: {
    assinadoFuncionarioEm: null,
    assinadoFuncionarioIp: null,
    assinadoGestorEm: null,
    assinadoGestorIp: null,
    assinadoGestorNome: null,
    bancoHorasSaldoTotalMinutos: 0
  },
  relatorio: {
    dias: [],
    diasTrabalhados: 0,
    horasTrabalhadasMinutos: 0,
    horasEsperadasMinutos: 0,
    saldoMinutos: 0
  },
  registro: { numero: "ESP-202611-TESTE", urlPagina: () => "" }
} as never);
confere(
  "título do PDF no mesmo padrão",
  (doc.info as { title: string }).title === "edna_modrach_novembro_2026"
);
confere(
  "período em destaque no cabeçalho",
  JSON.stringify((doc.content as unknown[])[0]).includes("NOVEMBRO DE 2026")
);
const fundo = JSON.stringify(
  (doc.background as ReturnType<typeof buildFundoSeguranca>)(1, { width: 595, height: 842 })
);
confere(
  "microtexto com o registro continua no arquivo",
  fundo.includes("ESP-202611-TESTE · PÁG 1")
);
confere("ondas continuam no arquivo", fundo.includes("polyline"));
confere("cores discretas", !fundo.includes("#EFE3E5") && !fundo.includes("#E4D6D8"));
console.log(`falhas=${falhas}`);
process.exit(falhas ? 1 : 0);
