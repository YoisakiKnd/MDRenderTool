import frames from 'virtual:diagram-frames';
import type { ThemeMode } from '../../core/protocol';
import { plantSource, type Language } from './source';

type Output = { svg: string } | { error: string } | { unavailable: string };
type Channel = {
  send(source: string, dark: boolean, receive: (output: Output) => void): void;
  close(): void;
};

// Download once per language, independently of any one view's lifetime.
// On a cold connection the bundle can take much longer than a diagram.
async function loadFrame(language: Language): Promise<string> {
  const { file, integrity } = frames[language];
  const url = import.meta.env.BASE_URL + file;
  const firstVisit = import.meta.env.PROD && !navigator.serviceWorker?.controller;
  const loading = new AbortController();
  const timeout = setTimeout(() => loading.abort(), 120000);
  try {
    const response = await fetch(url, { integrity, signal: loading.signal, mode: 'same-origin', redirect: 'error' });
    if (!response.ok) throw new Error(`图表引擎下载失败 (HTTP ${response.status})`);
    // The first page may request a frame before its service worker takes control.
    if (firstVisit && 'caches' in window) {
      const copy = response.clone();
      void caches.open('mdrt-immutable-v1').then(cache => cache.put(url, copy)).catch(() => {});
    }
    return await response.text();
  } catch (error) {
    if (loading.signal.aborted) throw new Error('图表引擎下载超时');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function sandbox(language: Language): Promise<Channel> {
  const html = await loadFrame(language);
  const frame = document.createElement('iframe');
  frame.sandbox.add('allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1200px;height:800px;visibility:hidden;pointer-events:none';
  const { port1, port2 } = new MessageChannel();
  const close = () => { port1.close(); frame.remove(); };

  // Wait for the actual bridge, not an iframe load event (which may also
  // fire for about:blank or a document whose script was blocked).
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('message', ready);
    };
    const ready = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.data !== 'mdrt:ready') return;
      cleanup();
      frame.contentWindow!.postMessage('mdrt:init', '*', [port2]);
      resolve();
    };
    const timer = setTimeout(() => {
      cleanup();
      close();
      reject(new Error('图表引擎初始化超时，请检查脚本加载和 CSP 配置'));
    }, 20000);
    window.addEventListener('message', ready);
    frame.srcdoc = html;
    document.body.append(frame);
  });
  return {
    send(source, dark, receive) {
      port1.onmessage = ({ data }) => receive(data);
      port1.postMessage({ source: language === 'plantuml' ? plantSource(source) : source, dark });
    },
    close,
  };
}

// Queue requests by language. A cancelled view may leave a useful download
// running, but a cancelled draw must not deliver its reply to the next view.
class Renderer {
  private channel?: Channel;
  private queue = Promise.resolve();
  private idle?: ReturnType<typeof setTimeout>;
  constructor(private readonly language: Language) {}

  private reset() {
    clearTimeout(this.idle);
    this.channel?.close();
    this.channel = undefined;
  }

  run(source: string, dark: boolean, signal: AbortSignal) {
    const job = this.queue.then(async (): Promise<Output> => {
      signal.throwIfAborted();
      clearTimeout(this.idle);
      try {
        this.channel ??= await sandbox(this.language);
        signal.throwIfAborted();
        const output = await this.draw(this.channel, source, dark, signal);
        if ('unavailable' in output) this.reset();
        return output;
      } catch (error) {
        signal.throwIfAborted();
        this.reset();
        return { unavailable: String(error) };
      } finally {
        if (this.channel) this.idle = setTimeout(() => this.reset(), 60000);
      }
    });
    this.queue = job.then(() => {}, () => {});
    return job;
  }

  private draw(channel: Channel, source: string, dark: boolean, signal: AbortSignal) {
    return new Promise<Output>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        cleanup();
        this.reset();
        reject(signal.reason);
      };
      const timeout = setTimeout(() => {
        cleanup();
        resolve({ unavailable: '图表渲染超时' });
      }, 15000);
      signal.addEventListener('abort', abort, { once: true });
      try {
        channel.send(source, dark, output => { cleanup(); resolve(output); });
      } catch (error) { cleanup(); reject(error); }
    });
  }
}

const engines: Record<Language, Renderer> = {
  plantuml: new Renderer('plantuml'),
  mermaid: new Renderer('mermaid'),
};

// SVG image mode disables scripts, external loads, DOM access and CSS leakage.
// Never interpolate either upstream engine's markup into the app's innerHTML.
function asImage(svg: string, language: Language) {
  if (typeof svg !== 'string' || svg.length > 8000000) throw new Error('图表输出过大。');
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (!(root instanceof SVGSVGElement)) throw new Error('图表 SVG 格式错误。');
  // PlantUML returns a diagnostic drawing via the success callback.
  if (language === 'plantuml') {
    const text = root.textContent ?? '';
    const diagnostic = /PlantUML version .*?\[From .+?\(line (\d+)\)\s*\]/.exec(text);
    if (diagnostic) return { status: 'error' as const, reason: text.slice(diagnostic.index + diagnostic[0].length).trim().slice(-400), errorLine: Number(diagnostic[1]) };
  }
  const view = root.viewBox.baseVal;
  const width = Math.ceil(view.width || parseFloat(root.getAttribute('width') ?? ''));
  const height = Math.ceil(view.height || parseFloat(root.getAttribute('height') ?? ''));
  if (!(width > 0 && height > 0 && width <= 16384 && height <= 16384)) throw new Error('图表尺寸超限。');
  const bytes = new TextEncoder().encode(svg);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  const size = `width="${width}" height="${height}"`;
  return {
    status: 'ok' as const, width, height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" class="mdrt-diagram" role="img" aria-label="${language}" viewBox="0 0 ${width} ${height}" ${size}><image ${size} xlink:href="data:image/svg+xml;base64,${btoa(binary)}"/></svg>`,
  };
}

export async function renderNative(language: Language, source: string, theme: ThemeMode, signal: AbortSignal) {
  const result = await engines[language].run(source, theme === 'dark', signal);
  if ('unavailable' in result) {
    console.warn(language, result.unavailable);
    return;
  }
  if ('error' in result) {
    const line = /\bline (\d+)/i.exec(result.error);
    return { status: 'error' as const, reason: result.error.slice(0, 400), errorLine: line ? Number(line[1]) : undefined };
  }
  let image;
  try { image = asImage(result.svg, language); }
  catch (error) {
    return { status: 'error' as const, reason: error instanceof Error ? error.message : '图表 SVG 格式错误。' };
  }
  if (image.errorLine && language === 'plantuml' && !/^\s*@start\w+/im.test(source)) image.errorLine = Math.max(1, image.errorLine - 1);
  return image;
}
