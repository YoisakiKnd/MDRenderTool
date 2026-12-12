import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const review = await readFile('tests/fixtures/review.puml', 'utf8');
const welcome = await readFile('src/content/welcome.md', 'utf8');
const samples = [...welcome.matchAll(/^```(mermaid|plantuml)\n([\s\S]*?)^```/gm)]
  .map(([, language, source]) => [language, source]);
assert.equal(samples.length, 8);
const path = 'assets/' + (await readdir('dist/assets')).find(file => /^client-[\w-]+\.js$/.test(file));
const browser = await chromium.launch();
const server = await preview({ base: process.env.MDRT_BASE ?? '/', preview: { host: '127.0.0.1', port: 4181, open: false } });
try {
  const page = await browser.newPage();
  const url = server.resolvedUrls.local[0];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(url)) errors.push(request.url());
  });
  page.on('console', message => {
    if (message.text().includes('Content Security Policy')) errors.push(message.text().slice(0, 400));
  });
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));

  async function render(fenceLang, source, expected, dark = false) {
    const answer = await page.evaluate(async ({ path, input, dark }) => {
      const { DiagramClient } = await import(path);
      const client = new DiagramClient(() => { throw new Error('Unexpected fallback to lightweight renderer'); });
      const result = await client.render({ ...input, sourceHash: crypto.randomUUID(), detectedType: 'unsupported' },
        dark ? 'dark' : 'light', new AbortController().signal);
      client.close();
      if (!result?.svg) return result;
      const bytes = Uint8Array.from(atob(result.svg.split('base64,')[1].split('"')[0]), c => c.charCodeAt(0));
      const image = new Image();
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(result.svg);
      await image.decode();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0, 300, 150);
      const pixels = new Set(new Uint32Array(ctx.getImageData(0, 0, 300, 150).data.buffer)).size;
      return { pixels, xml: new TextDecoder().decode(bytes) };
    }, { path: new URL(path, url).href, input: { fenceLang, source }, dark });
    if (typeof expected === 'number') {
      assert.equal(answer?.status, 'error', source);
      assert.equal(answer.errorLine, expected);
      return;
    }
    assert.ok(answer?.pixels > 5, source + '\n' + (answer?.reason ?? errors.join('\n')));
    if (expected) assert.match(answer.xml, expected);
    return answer.xml;
  }

  for (const sample of samples) await render(...sample);
  await render('mermaid', 'mindmap\n  root((Root))\n    NewBranch', /NewBranch/);
  await render('mermaid', 'erDiagram\n  CUSTOMER ||--o{ ORDER : places', /places/);
  await render('mermaid', '---\nconfig:\n  theme: forest\n---\nflowchart LR\n A@{ shape: doc, label: "Invoice" } --> B', /Invoice/);
  await render('plantuml', '@startuml\nstart\nrepeat\n:Review;\nrepeat while (Retry?) is (yes)\nstop\n@enduml', /Review/);
  await render('plantuml', '@startuml\n!theme plain\nskinparam classBackgroundColor #FF8899\nclass Order\nOrder *-- LineItem\n@enduml', /#FF8899/i);
  await render('plantuml', '@startuml\n[*] --> Editing\nEditing -right-> Saved\nSaved --> [*]\n@enduml', /Editing/);
  await render('plantuml', '@startgantt\nproject starts 2026-11-01\n[Ship] lasts 3 days\n@endgantt', /Ship/);
  await render('plantuml', '@startuml\nskinparam note {\n BackgroundColor #FCEDEF\n}\nA -> B\nnote right: hello\n@enduml', /#FCEDEF/i);
  await render('plantuml', '@startuml\nparticipant A\nunknown statement\n@enduml', 3);
  await render('mermaid', 'sequenceDiagram\ninvalid', 2);

  const blocked = await page.evaluate(async path => {
    const { DiagramClient } = await import(path);
    const client = new DiagramClient(() => { throw new Error('Unexpected render'); });
    return (await client.render({ source: '@startuml\n!include https://example.test/text\n@enduml', fenceLang: 'plantuml' },
      'light', new AbortController().signal)).status;
  }, new URL(path, url).href);
  assert.equal(blocked, 'unsupported');

  // Exercise the real editor, Markdown worker, DiagramClient and export action.
  const raw = '```plantuml\n' + review + '\n```';
  const escaped = raw.replaceAll('`', '\\`').replaceAll('\n', '\\\n').replaceAll('== 阶段', '\\== 阶段')
    .replaceAll('~', '\\~').replace(/^  /gm, '&#x20; ');
  await page.locator('.cm-content').evaluate((editor, text) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text], 'review.md', { type: 'text/markdown' }));
    editor.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
  }, escaped);
  const graphic = page.locator('.diagram-block svg[aria-label="plantuml"] image').first();
  await page.waitForFunction(() => [...document.querySelectorAll('.diagram-block image')].some(image =>
    atob(image.href.baseVal.split(',')[1]).includes('#14A896')));
  const svg = await graphic.evaluate(image => atob(image.href.baseVal.split(',')[1]));
  for (const color of ['#F7F9FC', '#E8F0FB', '#B9CDE8', '#22304A', '#E6F6F3', '#14A896']) assert.ok(svg.includes(color), color);
  assert.equal(svg.match(/class="participant-lifeline"/g)?.length, 7);
  assert.equal(new Set(svg.match(/id="msg\d+"/g)).size, 6);
  await graphic.hover();
  await page.getByRole('button', { name: '导出图表 PNG' }).click();
  const pending = page.waitForEvent('download');
  await page.getByText('2× PNG', { exact: true }).click();
  const file = await pending;
  assert.equal(await file.failure(), null);
  assert.ok((await readFile(await file.path())).length > 10000);
  if (process.argv.includes('--save-preview')) {
    const output = join(await mkdtemp(join(tmpdir(), 'mdrt-diagram-')), 'review.png');
    await file.saveAs(output);
    console.log(output);
  }

  await page.context().setOffline(true);
  await page.reload();
  await render('plantuml', review.replace('NiceGUI', 'OfflineTest'), /OfflineTest/, true);
  await render('mermaid', 'flowchart LR\n  Local --> OfflineTest', /OfflineTest/, true);
  assert.deepEqual(errors, []);
  console.log('Native diagrams, escaped paste, SVG colours, PNG download and offline rerender passed.');
} finally {
  await browser.close();
  await server.close();
}
