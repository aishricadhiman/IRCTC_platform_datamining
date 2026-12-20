// Renders every Mermaid diagram (*.mmd) in the project to SVG and PNG next to its source.
//
//   npm run diagrams
//
// Needs Google Chrome (driven by playwright-core, like the demo recorder) and
// network access for the Mermaid library. The .mmd files are the source; the
// images are what the documents embed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MERMAID = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js';

function find(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'dev-files', '.git'].includes(entry.name)) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) find(p, out);
    else if (entry.name.endsWith('.mmd')) out.push(p);
  }
  return out;
}

const only = process.argv[2];
const files = find(root).filter((f) => !only || f.includes(only));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1600, height: 1200 } });
await page.setContent(`<!doctype html><html><head><style>body{margin:0;background:#fff}#out{display:inline-block;padding:16px}</style></head><body><div id="out"></div><script src="${MERMAID}"></script></body></html>`);
await page.waitForFunction(() => window.mermaid);
await page.evaluate(() =>
  window.mermaid.initialize({
    startOnLoad: false,
    theme: 'neutral',
    securityLevel: 'strict',
    fontFamily: 'Helvetica, Arial, sans-serif',
    flowchart: { curve: 'basis', padding: 12 },
    er: { fontSize: 13 },
    sequence: { mirrorActors: false },
  }),
);

let failed = 0;
for (const [i, file] of files.entries()) {
  const code = fs.readFileSync(file, 'utf8');
  try {
    const svg = await page.evaluate(async ([id, source]) => {
      const { svg } = await window.mermaid.render(id, source);
      const out = document.getElementById('out');
      out.innerHTML = svg;
      // Mermaid sizes the SVG to the page width; draw it at its natural size instead.
      const el = out.querySelector('svg');
      const [, , width, height] = el.getAttribute('viewBox').split(/\s+/).map(Number);
      el.setAttribute('width', String(Math.ceil(width)));
      el.setAttribute('height', String(Math.ceil(height)));
      el.style.maxWidth = 'none';
      return el.outerHTML;
    }, [`diagram${i}`, code]);
    const base = file.replace(/\.mmd$/, '');
    fs.writeFileSync(`${base}.svg`, svg);
    await page.locator('#out').screenshot({ path: `${base}.png` });
    console.log(`rendered ${path.relative(root, base)}.{svg,png}`);
  } catch (err) {
    failed += 1;
    console.error(`FAILED ${path.relative(root, file)}: ${String(err.message).split('\n')[0]}`);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
