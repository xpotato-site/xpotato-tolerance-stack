import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';

const src = new URL('./src/', import.meta.url);
const dest = new URL('./dist/tolerance-stack/', import.meta.url);
await mkdir(dest, { recursive: true });
for (const file of ['index.html', 'style.css', 'main.mjs', 'model.mjs']) {
  await copyFile(new URL(file, src), new URL(file, dest));
}

// Local files cannot portably import sibling ES modules. Embed those same bytes
// in a local entry script so the distribution also opens directly from disk.
const imports = [];
for (const file of ['model.mjs', 'main.mjs']) {
  const source = await readFile(new URL(file, dest));
  const url = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  imports.push(`import(${JSON.stringify(url)})`);
}
const entry = `Promise.all([${imports.join(',')}])\n  .then(([model, ui]) => ui.start(model))\n  .catch(() => { document.getElementById('status').textContent = '計算モジュールを読み込めませんでした。配布版を作り直してください。'; });\n`;
await writeFile(new URL('offline-entry.js', dest), entry, 'utf8');
