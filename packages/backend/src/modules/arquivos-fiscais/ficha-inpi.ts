/**
 * Dados para preencher o formulário de registro de programa de computador no INPI (e-Software).
 * Não é um formulário oficial nem é enviado ao INPI: reúne o que o formulário pede, com o hash
 * lacrado do código-fonte. A Declaração de Veracidade é emitida pelo próprio INPI.
 */
import { CAMPOS_APLICACAO_INPI, LINGUAGENS_INPI, TIPOS_PROGRAMA_INPI } from "./dados-programa-inpi";

export interface DadosFichaInpi {
  titulo: string;
  versao: string;
  hash: { algoritmo: string; resumo: string; seladoEm: string | null; arquivos: number };
  /** SHA-256 do pacote .tar.gz guardado pelo titular (conferência), quando disponível. */
  pacote: { nome: string; sha256: string } | null;
  /** true = o código atual difere do lacre: o hash não representa o que está em produção. */
  divergente: boolean;
  titular: { razao: string; cnpj: string; endereco: string; email: string };
  geradoEm: string;
}

const BRANCO = "________________________________________ (a preencher)";

const fmtCnpj = (c: string) =>
  c.length === 14 ? c.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : c;

export function conteudoFichaInpi(d: DadosFichaInpi) {
  const secao = (t: string) => ({ text: t, bold: true, fontSize: 12.5, margin: [0, 10, 0, 5] });
  const campo = (rotulo: string, valor: string) => ({
    text: [{ text: `${rotulo}: `, bold: true }, { text: valor || BRANCO }],
    margin: [0, 0, 0, 3]
  });
  return [
    {
      text: "DADOS PARA O REGISTRO DE PROGRAMA DE COMPUTADOR NO INPI (REP-P)",
      bold: true,
      alignment: "center",
      margin: [0, 0, 0, 4]
    },
    {
      text: `Documento de apoio ao preenchimento do e-Software — gerado em ${d.geradoEm}. Não é o formulário oficial.`,
      alignment: "center",
      fontSize: 9.5,
      margin: [0, 0, 0, 8]
    },
    ...(d.divergente
      ? [
          {
            text: "ATENÇÃO: o código-fonte atual difere do lacre. Não protocole com este hash antes de lacrar novamente.",
            bold: true,
            color: "#b91c1c",
            margin: [0, 0, 0, 8]
          }
        ]
      : []),

    secao("1. Resumo digital (hash) — versão inicial registrada"),
    campo("Algoritmo hash", d.hash.algoritmo),
    campo("Resumo digital hash", d.hash.resumo),
    campo(
      "Como foi calculado",
      `SHA-256 da lista ordenada dos ${d.hash.arquivos} itens do núcleo de registro de ponto (nome, tamanho e SHA-256 de cada um). Lacrado em ${d.hash.seladoEm ?? "data não informada"}.`
    ),
    ...(d.pacote
      ? [
          campo(
            "Pacote guardado pelo titular",
            `${d.pacote.nome} — SHA-256 ${d.pacote.sha256} (conferência; não é o valor informado acima)`
          )
        ]
      : []),
    {
      text: "O titular deve guardar o código-fonte, o pacote e a lista de arquivos sem alteração: o INPI recebe apenas o resumo digital (IN do INPI, art. 2º; Lei nº 9.609/1998, art. 3º, § 1º, III).",
      fontSize: 10,
      alignment: "justify",
      margin: [0, 2, 0, 0]
    },

    secao("2. Dados do programa (na ordem do formulário)"),
    campo("Data de publicação", ""),
    campo("Data de criação", ""),
    {
      text: "A data de publicação deve ser, no mínimo, igual à data de criação (a tutela é de 50 anos a partir de 1º de janeiro do ano seguinte à publicação ou, sem ela, à criação — Lei nº 9.609/1998, art. 2º, § 2º).",
      fontSize: 9.5,
      margin: [0, 0, 0, 3]
    },
    campo("Título", d.titulo),
    campo("Versão", d.versao),
    campo(
      "Linguagem (botão “Adicionar Linguagem”; se não houver na lista, usar “Outros” e digitar)",
      LINGUAGENS_INPI
    ),
    campo("Campo de aplicação (botão “Pesquisar Campo de Aplicação”) — sugestão", " "),
    {
      ul: CAMPOS_APLICACAO_INPI,
      margin: [8, 0, 0, 3]
    },
    campo("Tipo de programa (botão “Pesquisar Tipo de Programa”) — sugestão", " "),
    { ul: TIPOS_PROGRAMA_INPI, margin: [8, 0, 0, 3] },
    {
      text: "Os códigos seguem o guia do INPI de 2017: confira a descrição na tela antes de confirmar e pesquise outros termos (ex.: “pessoal”, “trabalho”).",
      fontSize: 9.5,
      margin: [0, 0, 0, 3]
    },
    campo("Algoritmo hash e Resumo digital hash", "os do item 1"),
    campo(
      "Descrição (para controle interno)",
      "Registro eletrônico de ponto (REP-P, Portaria MTP nº 671/2021): marcações com NSR, livro de eventos e dados do AFD."
    ),
    campo("Programa derivado de outro", "Não"),

    secao("3. Titular"),
    campo("Nome / razão social", d.titular.razao),
    campo("CNPJ", fmtCnpj(d.titular.cnpj)),
    campo("Endereço", d.titular.endereco),
    campo("E-mail", d.titular.email),

    secao("4. Autores (pessoas físicas que desenvolveram o programa)"),
    ...[1, 2, 3].flatMap((n) => [campo(`Autor ${n} — nome`, ""), campo(`Autor ${n} — CPF`, "")]),
    {
      text: "Guarde o documento que transfere ao titular os direitos patrimoniais (contrato, vínculo ou cessão), quando o autor não for o titular.",
      fontSize: 10,
      margin: [0, 2, 0, 0]
    },

    /* Começa na 2ª página para o passo a passo não ficar partido. */
    { ...secao("5. Passo a passo"), pageBreak: "before" },
    {
      ol: [
        "Cadastrar o titular no e-INPI.",
        "Emitir e pagar a GRU do serviço 730 (conferir o valor vigente na tabela do INPI).",
        "No e-Software (o guia do INPI de 2017 indica https://gru.inpi.gov.br/peticionamentoeletronico/), informar o número da GRU e preencher os dados acima.",
        "Em “Algoritmo hash” selecionar SHA-256 e colar o resumo digital do item 1.",
        "Baixar a Declaração de Veracidade, assinar com certificado digital ICP-Brasil (do titular ou do procurador, com procuração) e anexar.",
        "Protocolar e anotar o número no sistema: Configurações, aba Instituição, Registro no INPI.",
        "Emitido o certificado, informar o número no sistema, gerar o Atestado Técnico e assiná-lo (PAdES, e-CPF)."
      ]
    }
  ];
}

export async function gerarFichaInpi(d: DadosFichaInpi): Promise<Buffer> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const PdfPrinter = require("pdfmake/src/printer");
  const printer = new PdfPrinter({
    Times: {
      normal: "Times-Roman",
      bold: "Times-Bold",
      italics: "Times-Italic",
      bolditalics: "Times-BoldItalic"
    }
  });
  const pdf = printer.createPdfKitDocument({
    pageSize: "A4",
    pageMargins: [50, 36, 50, 36],
    defaultStyle: { font: "Times", fontSize: 10.5, lineHeight: 1.15 },
    info: { title: "Dados para registro de programa de computador no INPI" },
    content: conteudoFichaInpi(d)
  });
  return new Promise<Buffer>((resolve, reject) => {
    const partes: Buffer[] = [];
    pdf.on("data", (c: Buffer) => partes.push(c));
    pdf.on("end", () => resolve(Buffer.concat(partes)));
    pdf.on("error", reject);
    pdf.end();
  });
}
