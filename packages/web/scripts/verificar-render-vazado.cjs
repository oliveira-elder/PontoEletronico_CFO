/**
 * Trava contra o "0 na tela": em JSX, `{numero && <X />}` imprime o 0 quando o número é 0.
 * Usa o verificador de tipos do TypeScript e aponta toda expressão `a && <...>` (e `a && b && ...`)
 * dentro de `{ }` do JSX cujo lado esquerdo possa ser `number`/`bigint`.
 * Correção: `{a > 0 && ...}`, `{!!a && ...}` ou `{a ? ... : null}`.
 * Uso: `npm run lint:render` (falha com exit 1 se achar).
 */
const path = require("path");
const ts = require("typescript");

const raiz = path.resolve(__dirname, "..");
const cfgPath = path.join(raiz, "tsconfig.json");
const cfg = ts.readConfigFile(cfgPath, ts.sys.readFile);
const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, raiz);
const program = ts.createProgram(parsed.fileNames, { ...parsed.options, noEmit: true });
const checker = program.getTypeChecker();

/** Tipos que o JSX aceita como "conteúdo" (ReactNode): têm objeto/elemento junto do número. */
function ehConteudoReact(tipo) {
  return tipo.isUnion() && tipo.types.some((t) => t.flags & ts.TypeFlags.Object);
}

function podeSerNumero(tipo) {
  /* `ReactNode` inclui `number` só por definição; o uso real é elemento: não é o 0 do contador. */
  if (ehConteudoReact(tipo)) return false;
  if (tipo.isUnion()) return tipo.types.some(podeSerNumero);
  if (tipo.flags & (ts.TypeFlags.Number | ts.TypeFlags.BigInt)) return true;
  if (tipo.flags & (ts.TypeFlags.NumberLiteral | ts.TypeFlags.BigIntLiteral)) return true;
  return false;
}

/** O lado esquerdo "vaza" se, ao ser falso, devolve um número (0/NaN) em vez de false/null. */
function ladoEsquerdoVaza(no) {
  const t = checker.getTypeAtLocation(no);
  return podeSerNumero(t);
}

const achados = [];
for (const sf of program.getSourceFiles()) {
  if (sf.isDeclarationFile || sf.fileName.includes("node_modules")) continue;
  if (!sf.fileName.startsWith(path.join(raiz, "src"))) continue;
  (function visitar(no) {
    if (
      ts.isJsxExpression(no) &&
      no.expression &&
      ts.isBinaryExpression(no.expression) &&
      no.expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    ) {
      /* Em `a && b && <X/>`, qualquer operando antes do último pode devolver o número. */
      let esq = no.expression.left;
      const operandos = [];
      while (
        ts.isBinaryExpression(esq) &&
        esq.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
      ) {
        operandos.unshift(esq.right);
        esq = esq.left;
      }
      operandos.unshift(esq);
      if (operandos.some(ladoEsquerdoVaza)) {
        const { line } = sf.getLineAndCharacterOfPosition(no.getStart());
        achados.push(
          `${path.relative(raiz, sf.fileName)}:${line + 1}  {${no.expression.getText().slice(0, 70).replace(/\s+/g, " ")}…}`
        );
      }
    }
    ts.forEachChild(no, visitar);
  })(sf);
}

if (achados.length) {
  console.error("Render que pode imprimir 0 na tela (use `x > 0 &&`, `!!x &&` ou ternário):");
  for (const a of achados) console.error("  " + a);
  process.exit(1);
}
console.log("OK: nenhum `{numero && <JSX/>}` encontrado.");
