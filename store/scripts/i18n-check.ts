/**
 * Checks the translations of the admin panel: each Arabic text given to t() or msg() needs its French, English and
 * Spanish translations in src/i18n/admin/messages, with the same {placeholders} and plural forms.
 *
 *   npm run i18n:check               missing, unused and inconsistent translations
 *   npm run i18n:check -- --raw      also the Arabic texts of the panel's files left outside t() and msg()
 *   npm run i18n:check -- --missing  only the texts without translation, one JSON string per line
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { ADMIN_MESSAGES } from '../src/i18n/admin/messages';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');
/** Folders whose files are all part of the panel. */
const PANEL_DIRS = ['src/app/admin', 'src/components/admin', 'src/app/api/admin'].map((dir) => path.join(ROOT, dir));
const ARABIC = /[؀-ۿ]/;
const args = new Set(process.argv.slice(2));

function filesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesOf(full);
    return /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

const relative = (file: string) => path.relative(ROOT, file).replaceAll('\\', '/');
const isPanelFile = (file: string, text: string) =>
  PANEL_DIRS.some((dir) => file.startsWith(dir + path.sep)) || /from '@\/i18n\/admin\//.test(text);

/** Where a text is used: file:line. */
const used = new Map<string, string[]>();
const problems: string[] = [];
const raw: string[] = [];

const isMarker = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === 't' || node.expression.text === 'msg');

for (const file of filesOf(SRC)) {
  const text = readFileSync(file, 'utf8');
  if (!isPanelFile(file, text) || file.includes(`${path.sep}i18n${path.sep}admin${path.sep}messages${path.sep}`)) continue;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const where = (node: ts.Node) => `${relative(file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

  const visit = (node: ts.Node, inKey: boolean) => {
    if (isMarker(node)) {
      const [first, ...rest] = node.arguments;
      if (first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) {
        const list = used.get(first.text) ?? [];
        list.push(where(first));
        used.set(first.text, list);
        visit(node.expression, inKey);
        for (const arg of rest) visit(arg, inKey);
        return;
      }
      if (first && ts.isTemplateExpression(first) && ARABIC.test(first.getText())) {
        problems.push(`${where(first)}  a template with \${…} is given to ${node.expression.getText()}(): use {placeholders}`);
      }
    }
    if (!inKey && args.has('--raw')) {
      const isText = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node);
      if (isText && ARABIC.test(node.getText()) && !ts.isImportDeclaration(node.parent)) {
        raw.push(`${where(node)}  ${node.getText().replace(/\s+/g, ' ').trim().slice(0, 140)}`);
      }
    }
    ts.forEachChild(node, (child) => visit(child, inKey));
  };
  visit(source, false);
}

/** Variables, plurals and their forms of a text: '{n, plural, one {# طلب} other {…}}' → ['n:plural', 'n:plural:other']. */
function shape(text: string): string[] {
  const found: string[] = [];
  const walk = (part: string) => {
    let i = 0;
    while (i < part.length) {
      const open = part.indexOf('{', i);
      if (open < 0) return;
      let depth = 0;
      let end = -1;
      for (let j = open; j < part.length; j++) {
        if (part[j] === '{') depth++;
        else if (part[j] === '}' && --depth === 0) {
          end = j;
          break;
        }
      }
      if (end < 0) return;
      const inner = part.slice(open + 1, end);
      const plural = /^\s*(\w+)\s*,\s*plural\s*,/.exec(inner);
      if (plural) {
        found.push(`${plural[1]}:plural`);
        const forms = /(=\d+|zero|one|two|few|many|other)\s*\{/g;
        let rest = inner.slice(plural[0].length);
        let form: RegExpExecArray | null;
        while ((form = forms.exec(rest))) {
          if (form[1] === 'other') found.push(`${plural[1]}:plural:other`);
          let d = 0;
          let k = form.index + form[0].length - 1;
          for (; k < rest.length; k++) {
            if (rest[k] === '{') d++;
            else if (rest[k] === '}' && --d === 0) break;
          }
          walk(rest.slice(form.index + form[0].length, k));
          rest = rest.slice(k + 1);
          forms.lastIndex = 0;
        }
      } else if (/^\w+$/.test(inner)) found.push(inner);
      i = end + 1;
    }
  };
  walk(text);
  return [...new Set(found)].sort();
}

const missing = [...used.keys()].filter((text) => !ADMIN_MESSAGES[text]);
if (args.has('--missing')) {
  for (const text of missing) console.log(JSON.stringify(text));
  process.exit(0);
}

const LANGS = ['fr', 'en', 'es'];
for (const [text, entry] of Object.entries(ADMIN_MESSAGES)) {
  if (!used.has(text)) problems.push(`unused translation: ${JSON.stringify(text)}`);
  const expected = shape(text).filter((part) => !part.endsWith(':other')).join(' ');
  entry.forEach((translated, i) => {
    if (!translated.trim()) return problems.push(`empty ${LANGS[i]}: ${JSON.stringify(text)}`);
    const got = shape(translated);
    const vars = got.filter((part) => !part.endsWith(':other')).join(' ');
    // A plural of the Arabic text may be a plain sentence in a language without that plural, and the reverse.
    const plainVars = (list: string) => list.split(' ').map((part) => part.replace(/:plural$/, '')).sort().join(' ');
    if (plainVars(vars) !== plainVars(expected)) {
      problems.push(`${LANGS[i]} placeholders {${vars}} ≠ {${expected}}: ${JSON.stringify(text)}`);
    }
    for (const part of got) {
      if (part.endsWith(':plural') && !got.includes(`${part}:other`)) problems.push(`${LANGS[i]} plural without "other": ${JSON.stringify(text)}`);
    }
  });
}

for (const text of missing) problems.push(`missing: ${JSON.stringify(text)}  (${used.get(text)![0]})`);
for (const line of raw) console.log(`not translatable: ${line}`);
for (const line of problems) console.log(line);
console.log(`\n${used.size} texts, ${Object.keys(ADMIN_MESSAGES).length} translated, ${missing.length} missing, ${problems.length - missing.length} other problems${args.has('--raw') ? `, ${raw.length} outside t()` : ''}.`);
process.exit(missing.length || problems.length ? 1 : 0);
