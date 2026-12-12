import frames from 'virtual:diagram-frames';
import { languageOf, type Language } from './native/source';
import { renderNative } from './native/render';
import { LRUCache } from '../core/lru';
import type { DiagramReply, DiagramSource, ThemeMode, WorkerRequest } from '../core/protocol';
import { getDiagram, setDiagram } from '../storage/diagram-idb';

const encoder = new TextEncoder();
type Answer = Omit<DiagramReply, 'type' | 'requestId' | 'sourceHash'>;
type Send = (message: WorkerRequest) => void;
type Job = { resolve: (reply: DiagramReply) => void; reject: (error: unknown) => void };

export class DiagramClient {
  private readonly jobs = new Map<string, Job>();
  private readonly memory = new LRUCache<string, Answer>({ maxEntries: 80, maxBytes: 4 * 1024 * 1024 });
  private readonly inflight = new Map<string, { promise: Promise<Answer>; controller: AbortController; clients: number }>();
  private nextId = 0;

  constructor(private readonly send: Send) {}

  receive(reply: DiagramReply): void {
    this.jobs.get(reply.requestId)?.resolve(reply);
  }

  close(): void {
    for (const flight of this.inflight.values()) flight.controller.abort();
    this.inflight.clear();
    this.memory.clear();
  }

  render(source: DiagramSource, theme: ThemeMode, signal: AbortSignal): Promise<Answer> {
    signal.throwIfAborted();
    if (source.source.length > 120000 || source.source.split('\n', 1201).length > 1200) {
      return Promise.resolve({ status: 'error', reason: '图表超过 1,200 行或 120,000 字符。', renderMs: 0 });
    }
    if (/^\s*!(?:include\w*|import)\b/im.test(source.source)) {
      return Promise.resolve({ status: 'unsupported', reason: 'PlantUML 外部包含指令不可用。', renderMs: 0 });
    }
    const language = languageOf(source);
    const version = language ? frames[language].file : 'local-1';
    const date = source.detectedType === 'gantt' ? new Date().toISOString().slice(0, 10) : '';
    const key = `${version}:${source.fenceLang}:${date}:${source.detectedType}:${theme}:${source.sourceHash}`;
    const memory = this.memory.get(key);
    if (memory) return Promise.resolve(memory);
    let existing = this.inflight.get(key);
    if (!existing) {
      const controller = new AbortController();
      const pending = this.renderViaStorage(source, theme, key, controller.signal, language);
      const created = { promise: pending, controller, clients: 0 };
      this.inflight.set(key, created);
      const release = () => { if (this.inflight.get(key) === created) this.inflight.delete(key); };
      void pending.then(release, release);
      existing = created;
    }
    const flight = existing;
    flight.clients++;
    return new Promise<Answer>((resolve, reject) => {
      let settled = false;
      const detach = (): boolean => {
        if (settled) return false;
        settled = true;
        flight.clients--;
        signal.removeEventListener('abort', abort);
        return true;
      };
      const abort = () => {
        if (!detach()) return;
        if (flight.clients === 0) {
          if (this.inflight.get(key) === flight) this.inflight.delete(key);
          flight.controller.abort();
        }
        reject(signal.reason);
      };
      signal.addEventListener('abort', abort, { once: true });
      void flight.promise.then(
        (answer) => { if (detach()) resolve(answer); },
        (error: unknown) => { if (detach()) reject(error); },
      );
    });
  }

  private async renderViaStorage(source: DiagramSource, theme: ThemeMode, key: string, signal: AbortSignal, language?: Language): Promise<Answer> {
    const started = performance.now();
    const diagramType = source.detectedType === 'unsupported' ? language ?? source.fenceLang : source.detectedType;
    const cached = await getDiagram(key).catch(() => undefined);
    signal.throwIfAborted();
    if (cached) {
      const { svg, width, height, byteSize } = cached;
      const reply: Answer = { status: 'ok', diagramType, svg, width, height, renderMs: performance.now() - started };
      this.memory.set(key, reply, byteSize);
      return reply;
    }

    const native = language && await renderNative(language, source.source, theme, signal);
    signal.throwIfAborted();
    const reply: Answer = native
      ? { ...native, diagramType, renderMs: performance.now() - started }
      : await this.workerRender(source, theme, signal);
    // A transient offline fallback must never replace the native result.
    if ((!language || native) && reply.status === 'ok' && reply.svg && reply.width && reply.height) {
      const graphic = { svg: reply.svg, width: reply.width, height: reply.height, byteSize: encoder.encode(reply.svg).byteLength, lastAccessedAt: Date.now() };
      this.memory.set(key, reply, graphic.byteSize);
      void setDiagram(key, graphic).catch(() => undefined);
    }
    return reply;
  }

  private workerRender(source: DiagramSource, theme: ThemeMode, signal: AbortSignal): Promise<Answer> {
    const requestId = String(++this.nextId);
    return new Promise<DiagramReply>((resolve, reject) => {
      const done = () => {
        this.jobs.delete(requestId);
        signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        done();
        this.send({ type: 'CANCEL_DIAGRAMS', requestIds: [requestId] });
        reject(signal.reason);
      };
      signal.addEventListener('abort', abort, { once: true });
      this.jobs.set(requestId, {
        resolve(value) { done(); resolve(value); },
        reject(error) { done(); reject(error); },
      });
      try { this.send({ type: 'RENDER_DIAGRAM', requestId, ...source, themeMode: theme }); }
      catch (error) { this.jobs.get(requestId)?.reject(error); }
    });
  }
}
