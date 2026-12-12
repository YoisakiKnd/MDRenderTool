import type { DiagramSource } from '../../core/protocol';

export type Language = 'plantuml' | 'mermaid';

// Explicit language fences go directly to the upstream parser. The small
// detector only supplies a display/cache hint, never a grammar allowlist.
export function languageOf({ fenceLang, source }: DiagramSource): Language | undefined {
  if (/^\s*@startpie\b/im.test(source)) return undefined; // MDRenderTool extension
  if (/^(?:plantuml|puml|uml)$/i.test(fenceLang) || /^\s*@start\w+/im.test(source)) return 'plantuml';
  if (fenceLang === 'mermaid' || /^\s*(?:sequenceDiagram|flowchart|graph|classDiagram|stateDiagram(?:-v2)?|erDiagram|mindmap|gantt|pie)\b/im.test(source)) return 'mermaid';
}

// Accept the trailing colour shorthand used in existing sequence documents.
// Match only a message prefix, never text after the colon or a declaration.
export function plantSource(source: string): string {
  const converted = source.replace(/^([ \t]*(?:"[^"\n]+"|[\p{L}\p{N}_.]+)[ \t]*)(--?)(>>?)([ \t]*(?:"[^"\n]+"|[\p{L}\p{N}_.]+))[ \t]+(#[\da-f]{6}|#[\da-f]{3})(?=[ \t]*:)/gimu,
    (_, start, dash, head, target, color) => `${start}-[${color}]${dash.slice(1)}${head}${target}`);
  return /^\s*@start\w+/im.test(converted) ? converted : '@startuml\n' + converted + '\n@enduml';
}
