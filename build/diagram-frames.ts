import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { transformWithEsbuild, type Plugin } from 'vite';

const require = createRequire(import.meta.url);
const read = (file: string) => readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
const dependency = (name: string) => read(require.resolve(name));

// Keep the opaque-origin frames offline-capable. Only fixed, build-time
// scripts are authorised by hash. No document content goes into their HTML.
export async function diagramFrames() {
  const bridge = read('src/lib/diagrams/native/frame.js');
  const uml = await transformWithEsbuild(dependency('@plantuml/core'), 'plantuml.js', {
    format: 'iife', globalName: 'plantuml', target: 'es2022', sourcemap: false, minifyWhitespace: true,
  });
  const hashes: string[] = [];
  const frames = new Map<string, string>();
  const assets: Record<string, { file: string; integrity: string }> = {};
  function add(name: string, parts: string[]) {
    const code = parts.concat(bridge).join('\n;\n');
    if (/<\/script|<script\b|\0/i.test(code)) throw new Error('Unexpected script delimiter in ' + name);
    const hash = "'sha256-" + createHash('sha256').update(code).digest('base64') + "'";
    hashes.push(hash);
    const policy = `default-src 'none'; script-src ${hash} 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'`;
    const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><body><script>${code}</script>`;
    const digest = createHash('sha256').update(html).digest('hex').slice(0, 16);
    const file = `assets/native-${name}-${digest}.txt`;
    frames.set(file, html);
    assets[name] = { file, integrity: 'sha256-' + createHash('sha256').update(html).digest('base64') };
  }
  add('mermaid', [dependency('mermaid/dist/mermaid.min.js')]);
  add('plantuml', ['viz-global', 'themes', 'openiconic', 'emoji'].map(name => dependency('@plantuml/core/' + name + '.js')).concat(uml.code));
  const scripts = "script-src 'self' 'wasm-unsafe-eval' " + hashes.join(' ');
  const headers = (file: string) => read('deploy/' + file).replace(/script-src [^;]+/, scripts);
  const plugin: Plugin = {
    name: 'mdrt:diagram-frames',
    resolveId(id) { if (id === 'virtual:diagram-frames') return '\0' + id; },
    load(id) {
      if (id !== '\0virtual:diagram-frames') return;
      return 'export default ' + JSON.stringify(assets);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const frame = frames.get(req.url?.slice(1) ?? '');
        if (!frame) return next();
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(frame);
      });
    },
    generateBundle() {
      for (const [fileName, source] of frames) this.emitFile({ type: 'asset', fileName, source });
      this.emitFile({ type: 'asset', fileName: '_headers', source: headers('_headers') });
      const notices = ['mermaid', '@plantuml/core'].map(name =>
        name + '\n' + read('node_modules/' + name + '/LICENSE'));
      this.emitFile({ type: 'asset', fileName: 'diagram-licenses.txt', source: notices.join('\n') });
    },
    async writeBundle() {
      const { mkdir, writeFile } = await import('node:fs/promises');
      await mkdir('build/generated', { recursive: true });
      await writeFile('build/generated/nginx.conf', headers('nginx.conf'));
    },
  };
  return { plugin, scripts };
}
