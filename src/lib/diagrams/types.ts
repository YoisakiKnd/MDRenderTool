import type { ThemeMode } from '../core/protocol';

export const diagramTypes = ['sequence', 'flowchart', 'class', 'state', 'er', 'mindmap', 'gantt', 'pie'] as const;
export type DiagramType = typeof diagramTypes[number];
export type DiagramDialect = 'mermaid' | 'plantuml' | 'generic';
export type Direction = 'TB' | 'BT' | 'LR' | 'RL';
export interface Point { x: number; y: number }
export interface Rect extends Point { width: number; height: number }
export interface DiagramGraphic { svg: string; width: number; height: number }

export interface DiagramEngine<IR = unknown> {
  readonly type: DiagramType;
  readonly version: string;
  parse(source: string, dialect: DiagramDialect): IR;
  render(ir: IR, options: { themeMode: ThemeMode }): DiagramGraphic;
}

export class DiagramSyntaxError extends Error {
  constructor(message: string, readonly line?: number) { super(message); }
}

export function sourceLines(source: string): { text: string; line: number }[] {
  const result: { text: string; line: number }[] = [];
  let blockComment = false;
  let styleTag = false;
  let skinDepth = 0;
  let skipBlockEnd: RegExp | undefined;

  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    let text = raw.trim();
    if (!text) continue;
    if (blockComment) {
      const close = text.indexOf("'/");
      if (close < 0) continue;
      blockComment = false;
      text = text.slice(close + 2).trim();
      if (!text) continue;
    }
    if (text.startsWith("/'")) {
      const close = text.indexOf("'/", 2);
      if (close < 0) { blockComment = true; continue; }
      text = text.slice(close + 2).trim();
      if (!text) continue;
    }
    if (styleTag) {
      if (/<\/style>/i.test(text)) styleTag = false;
      continue;
    }
    if (/^<style\b/i.test(text)) {
      if (!/<\/style>/i.test(text)) styleTag = true;
      continue;
    }
    if (skinDepth > 0) {
      for (const ch of text) {
        if (ch === '{') skinDepth++;
        else if (ch === '}') skinDepth = Math.max(0, skinDepth - 1);
      }
      continue;
    }
    if (skipBlockEnd) {
      if (skipBlockEnd.test(text)) skipBlockEnd = undefined;
      continue;
    }
    if (/^(?:%%|'|@(?:start|end)\w+|!(?:theme|pragma)\b)/i.test(text)) continue;
    if (/^skinparam\b/i.test(text)) {
      let delta = 0;
      for (const ch of text) {
        if (ch === '{') delta++;
        else if (ch === '}') delta--;
      }
      if (delta > 0) skinDepth = delta;
      continue;
    }
    if (/^(?:hide\s+(?:footbox|unlinked|stereotype|circle|empty\b.*)|show\s+footbox|scale\s+\d.*|skin\s+\S+)$/i.test(text)) continue;
    if (/^(?:header|footer|legend)\b/i.test(text) && !/[:\->]/.test(text)) {
      if (/^(?:header|footer|legend)(?:\s+(?:left|right|center))?$/i.test(text)) {
        const tag = text.split(/\s/, 1)[0].toLowerCase();
        skipBlockEnd = new RegExp(`^end\\s*${tag}$`, 'i');
      }
      continue;
    }
    result.push({ text, line: index + 1 });
  }
  return result;
}

export function unquote(value: string): string {
  return value.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/\\"/g, '"').replace(/\\n/g, '\n');
}

export function directionOf(input: string): Direction {
  const direction = input.toUpperCase();
  return direction === 'LR' || direction === 'RL' || direction === 'BT' ? direction : 'TB';
}
