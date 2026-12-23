// Builds index.html from page.src.html:  node docs/explainer/build.mjs
// <x-code file="path" cap="...">  lines of code, each optionally followed by " ¦ note"  </x-code>
// Every piece of quoted code (split at "…") must exist in the real file, ignoring white space, or the build stops.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)),
  root = resolve(here, '../..'),
  esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
let bad = 0,
  count = 0;
const tight = (s) => s.replace(/\s+/g, '');
function lines(file, code) {
  // first and last source line of the quoted pieces
  const src = readFileSync(resolve(root, file), 'utf8'),
    map = [];
  let line = 1,
    flat = '';
  for (const ch of src) {
    if (ch === '\n') line++;
    else if (!/\s/.test(ch)) {
      flat += ch;
      map.push(line);
    }
  }
  let lo = Infinity,
    hi = 0,
    from = 0;
  for (const part of code.split('…').map(tight).filter(Boolean)) {
    let at = flat.indexOf(part, from);
    if (at < 0) at = flat.indexOf(part);
    if (at < 0) {
      bad++;
      console.error(`NOT IN ${file}: ${part.slice(0, 90)}`);
      continue;
    }
    from = at + part.length;
    lo = Math.min(lo, map[at]);
    hi = Math.max(hi, map[from - 1]);
  }
  return lo === hi ? `line ${lo}` : `lines ${lo} to ${hi}`;
}
const paint = (s) =>
  esc(s).replace(
    /(\/\/.*$|#(?![0-9a-f]{6}).*$)|('[^']*'|`[^`]*`)|\b(const|let|for|if|else|while|return|new|await|async|function|def|in|of|import|export|class|this)\b|\b(0b[01]+|\d[\d.e-]*)\b/g,
    (m, c, q, k, n) => (c ? `<i>${m}</i>` : q ? `<q>${m}</q>` : k ? `<b>${m}</b>` : n ? `<u>${m}</u>` : m),
  );
let html = readFileSync(resolve(here, 'page.src.html'), 'utf8');
html = html.replace(/<x-code file="([^"]+)" cap="([^"]+)">\n?([\s\S]*?)<\/x-code>/g, (_, file, cap, body) => {
  count++;
  let n = 0;
  const notes = [],
    rows = body
      .replace(/\s+$/, '')
      .split('\n')
      .map((l) => {
        const [code, note] = l.split('¦');
        if (note) {
          notes.push(note.trim());
          n++;
        }
        return { code: code.replace(/\s+$/, ''), n: note ? n : 0 };
      });
  const where = lines(file, rows.map((r) => r.code).join('\n'));
  return `<figure class="code"><figcaption><b>${cap}</b><span>${file}, ${where}</span></figcaption><div><pre tabindex="0"><code>${rows.map((r) => paint(r.code) + (r.n ? ` <s>${r.n}</s>` : '')).join('\n')}</code></pre><ol>${notes.map((x) => `<li>${x}</li>`).join('')}</ol></div></figure>`;
});
// [[range id|label|min|max|step|value|unit]]
html = html.replace(
  /\[\[range ([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^|]+)\|([^\]]*)\]\]/g,
  (_, id, label, a, b, st, v, unit) =>
    `<label for="${id}"><span>${label} <output id="${id}-o" data-u="${unit}">${v}${unit}</output></span><input type="range" id="${id}" min="${a}" max="${b}" step="${st}" value="${v}"></label>`,
);
html = html.replace(
  /<x-do>([\s\S]*?)<\/x-do>/g,
  (_, c) =>
    `<div class="do"><pre tabindex="0"><code>${esc(c.trim())}</code></pre><button type="button" class="copy">Copy</button></div>`,
);
if (bad) {
  console.error(`${bad} quoted piece(s) do not match the source`);
  process.exit(1);
}
writeFileSync(resolve(here, 'index.html'), html);
console.log(`index.html: ${count} code quotes checked, ${(html.length / 1024).toFixed(0)} KB`);
