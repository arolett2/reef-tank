// Builds the explainer page from page.src.html, and checks that every line of code it quotes is real.
//   node docs/explainer/build.mjs               writes index.html beside this file
//   node docs/explainer/build.mjs <folder>      also copies the finished page there
//
// Marks used in page.src.html:
//   <x-code file="path" cap="...">              quoted code; each line may end with " ¦ note"
//   <x-do>...</x-do>                            something to paste, with a Copy button
//   [[range id|label|min|max|step|value|unit]]  a slider
//
// Quoted code may skip parts with "…". Every remaining piece must exist in the named file, ignoring
// white space, or the build stops: a teaching page must not drift from the code.
// It also stops if the page would load a font, picture or script from another server. That server would
// learn of every reader, and the page would not work offline. Links to other sites are fine.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const withoutSpace = (text) => text.replace(/\s+/g, '');

let quotes = 0;
let wrongQuotes = 0;

/** Finds quoted code in its source file and says which lines it came from. */
function findLines(file, code) {
  const source = readFileSync(resolve(root, file), 'utf8');
  const lineOf = []; // line number of each character that is not white space
  let line = 1;
  for (const character of source) {
    if (character === '\n') line++;
    else if (!/\s/.test(character)) lineOf.push(line);
  }
  const flat = withoutSpace(source);
  let first = Infinity;
  let last = 0;
  let from = 0;
  for (const piece of code.split('…').map(withoutSpace).filter(Boolean)) {
    let at = flat.indexOf(piece, from);
    if (at < 0) at = flat.indexOf(piece);
    if (at < 0) {
      wrongQuotes++;
      console.error(`NOT IN ${file}: ${piece.slice(0, 90)}`);
      continue;
    }
    from = at + piece.length;
    first = Math.min(first, lineOf[at]);
    last = Math.max(last, lineOf[from - 1]);
  }
  return first === last ? `line ${first}` : `lines ${first} to ${last}`;
}

/** Very small syntax colouring: comments, strings, keywords and numbers. */
function colour(code) {
  const tokens =
    /(\/\/.*$|#(?![0-9a-f]{6}).*$)|('[^']*'|`[^`]*`)|\b(const|let|for|if|else|while|return|new|await|async|function|def|in|of|import|export|class|this)\b|\b(0b[01]+|\d[\d.e-]*)\b/g;
  return escapeHtml(code).replace(tokens, (match, comment, string, keyword, number) => {
    if (comment) return `<i>${match}</i>`;
    if (string) return `<q>${match}</q>`;
    if (keyword) return `<b>${match}</b>`;
    return number ? `<u>${match}</u>` : match;
  });
}

function codeFigure(_, file, caption, body) {
  quotes++;
  const notes = [];
  const rows = body
    .replace(/\s+$/, '')
    .split('\n')
    .map((row) => {
      const [code, note] = row.split('¦');
      if (note) notes.push(note.trim());
      return { code: code.replace(/\s+$/, ''), note: note ? notes.length : 0 };
    });
  const where = findLines(file, rows.map((row) => row.code).join('\n'));
  const code = rows.map((row) => colour(row.code) + (row.note ? ` <s>${row.note}</s>` : '')).join('\n');
  const list = notes.map((note) => `<li>${note}</li>`).join('');
  return `<figure class="code"><figcaption><b>${caption}</b><span>${file}, ${where}</span></figcaption><div><pre tabindex="0"><code>${code}</code></pre><ol>${list}</ol></div></figure>`;
}

const slider = (_, id, label, min, max, step, value, unit) =>
  `<label for="${id}"><span>${label} <output id="${id}-o" data-u="${unit}">${value}${unit}</output></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;

const copyBox = (_, text) =>
  `<div class="do"><pre tabindex="0"><code>${escapeHtml(text.trim())}</code></pre><button type="button" class="copy">Copy</button></div>`;

const html = readFileSync(resolve(here, 'page.src.html'), 'utf8')
  .replace(/<x-code file="([^"]+)" cap="([^"]+)">\n?([\s\S]*?)<\/x-code>/g, codeFigure)
  .replace(/\[\[range ([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^\]]*)\]\]/g, slider)
  .replace(/<x-do>([\s\S]*?)<\/x-do>/g, copyBox);

/** Whatever makes a browser fetch a file from an address with a host in it. */
const LOADS_FROM_A_HOST = [
  /<link\b[^>]*\bhref=["']?(?:https?:)?\/\/[^"'>\s]*/gi,
  /<[^>]*\bsrc(?:set)?=["']?(?:https?:)?\/\/[^"'>\s]*/gi,
  /\burl\(\s*["']?(?:https?:)?\/\/[^"')\s]*/gi,
  /@import\s+["'](?:https?:)?\/\/[^"']*/gi,
  /\b(?:fetch|import)\(\s*["'`](?:https?:)?\/\/[^"'`]*/gi,
];

let outsideLoads = 0;
const texts = { 'page.src.html': html };
for (const name of ['app.js', 'style.css']) texts[name] = readFileSync(resolve(here, name), 'utf8');
for (const [name, text] of Object.entries(texts)) {
  for (const [load] of LOADS_FROM_A_HOST.flatMap((pattern) => [...text.matchAll(pattern)])) {
    outsideLoads++;
    console.error(`${name} LOADS FROM ANOTHER SERVER: ${load}`);
  }
}

if (outsideLoads) process.exit(1);
if (wrongQuotes) {
  console.error(`${wrongQuotes} quoted piece(s) do not match the source`);
  process.exit(1);
}
writeFileSync(resolve(here, 'index.html'), html);
console.log(`index.html: ${quotes} code quotes checked, ${(html.length / 1024).toFixed(0)} KB`);

const target = process.argv[2];
if (target) {
  mkdirSync(target, { recursive: true });
  for (const name of ['index.html', 'app.js', 'style.css', 'img'])
    cpSync(resolve(here, name), resolve(target, name), { recursive: true });
}
