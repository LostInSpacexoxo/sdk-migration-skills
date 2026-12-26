import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { exchanges, resolveVenue, venues, type Exchange } from "./venues.js";

function* files(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name.startsWith(".") ||
      ["node_modules", "dist", "build", "coverage", "vendor"].includes(
        entry.name,
      )
    )
      continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (
      entry.isFile() &&
      /\.[cm]?[jt]sx?$/.test(path) &&
      !path.endsWith(".d.ts")
    )
      yield path;
  }
}
type Finding = {
  file: string;
  line: number;
  kind: "import" | "call" | "signing";
  source: string;
  exchange: string;
  sdk: string;
  target: string;
};
const signatureHeaders: ReadonlyMap<string, Exchange> = new Map([
  ["ok-access-sign", "okx"],
  ["access-sign", "bitget"],
  ["x-bapi-sign", "bybit"],
  ["kc-api-sign", "kucoin"],
  ["cb-access-sign", "coinbase"],
  ["api-sign", "kraken"],
  ["x-mbx-apikey", "binance"],
]);
const hints: Partial<Record<Exchange, RegExp>> = {
  gateio: /gateio|gate\.io|gateapi|api\.gate\.com/i,
  kucoin: /kucoin|kc-api-/i,
  htx: /htx\.|huobi|hbdm/i,
  binance: /binance|x-mbx-/i,
  coinbase: /coinbase|cb-access-/i,
  bybit: /bybit|x-bapi-/i,
  okx: /okx|ok-access-/i,
  bitget: /bitget|^access-sign$/i,
};
export function audit(root: string) {
  const rows: Finding[] = [];
  for (const path of files(root)) {
    const source = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const bindings = new Map<string, Exchange>();
    const strings: string[] = [];
    const cryptoNames = new Map<string, string>();
    const headers = new Map<Exchange, ts.Node>();
    const calls: ts.CallExpression[] = [];
    const imports: ts.Node[] = [];
    const names = new Set<Exchange>();
    function resolve(node: ts.Expression): Exchange | undefined {
      if (ts.isNewExpression(node)) return resolve(node.expression);
      if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteral(node.argumentExpression)
      )
        return resolveVenue(node.argumentExpression.text);
      const name = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : node.getText(source);
      return bindings.get(name) ?? resolveVenue(name);
    }
    function bind(key: string, name: string) {
      const venue = resolveVenue(name);
      if (venue) {
        bindings.set(key, venue);
        names.add(venue);
      }
    }
    function visit(node: ts.Node) {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        /^(node:)?crypto$/.test(node.moduleSpecifier.text)
      ) {
        const clause = node.importClause?.namedBindings;
        if (clause && ts.isNamedImports(clause))
          for (const item of clause.elements)
            if (item.propertyName)
              cryptoNames.set(item.name.text, item.propertyName.text);
      }
      if (
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      )
        strings.push(node.text);
      if (ts.isStringLiteralLike(node)) {
        const venue = signatureHeaders.get(node.text.toLowerCase());
        if (venue) headers.set(venue, node);
        strings.push(node.text);
        if (/^ccxt(?:\/pro|\.pro)?$/.test(node.text)) {
          const parent = node.parent;
          if (ts.isImportDeclaration(parent)) {
            imports.push(parent);
            const named = parent.importClause?.namedBindings;
            if (named && ts.isNamedImports(named))
              for (const item of named.elements)
                bind(item.name.text, item.propertyName?.text ?? item.name.text);
          } else if (
            ts.isCallExpression(parent) &&
            ["require", "import"].includes(parent.expression.getText(source))
          ) {
            imports.push(parent);
            const decl = parent.parent;
            if (
              ts.isVariableDeclaration(decl) &&
              ts.isObjectBindingPattern(decl.name)
            )
              for (const item of decl.name.elements)
                bind(
                  item.name.getText(source),
                  item.propertyName?.getText(source) ??
                    item.name.getText(source),
                );
          }
        }
      }
      if (ts.isNewExpression(node)) {
        const venue = resolve(node);
        if (venue) {
          names.add(venue);
          if (ts.isVariableDeclaration(node.parent))
            bindings.set(node.parent.name.getText(source), venue);
        }
      }
      if (ts.isCallExpression(node)) calls.push(node);
      ts.forEachChild(node, visit);
    }
    visit(source);
    const matches = exchanges.filter((v) =>
      strings.some(
        (str) => hints[v]?.test(str) ?? str.toLowerCase().includes(v),
      ),
    );
    function emit(
      node: ts.Node,
      kind: Finding["kind"],
      method: string,
      venue?: Exchange,
    ) {
      const record = venue && venues[venue];
      const mapped = record?.methods[method as keyof typeof record.methods];
      rows.push({
        file: relative(root, path),
        line:
          source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        kind,
        source: method,
        exchange: venue ?? "unknown",
        sdk: record?.sdk ?? "identify exchange",
        target: record
          ? method.startsWith("watch")
            ? record.watch
            : record.client + (mapped ? "." + mapped : "")
          : "review manually",
      });
    }
    for (const node of imports)
      for (const venue of names.size ? names : [undefined])
        emit(node, "import", "ccxt", venue);
    for (const [venue, node] of headers)
      emit(node, "signing", "auth header", venue);
    for (const node of calls) {
      const expr = node.expression;
      const name = ts.isPropertyAccessExpression(expr)
        ? expr.name.text
        : (cryptoNames.get(expr.getText(source)) ?? expr.getText(source));
      if (
        ts.isPropertyAccessExpression(expr) &&
        /^(fetchTicker|fetchOrderBook|fetchOHLCV|createOrder|cancelOrder|watch\w+)$/.test(
          name,
        )
      ) {
        const venue = resolve(expr.expression);
        if (imports.length || venue)
          emit(
            node,
            "call",
            name,
            venue ?? (names.size === 1 ? [...names][0] : undefined),
          );
      }
      if (
        /^(createHmac|HmacSHA\d+|createSign|sign|signTypedData|signMessage|signAsync|ed25519Sign|hmac|hmacSha256|hmacSha512)$/.test(
          name,
        )
      ) {
        for (const venue of matches.length ? matches : [undefined])
          emit(node, "signing", name, venue);
      }
    }
  }
  return rows;
}
