import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { languageOf, plantSource } from '../src/lib/diagrams/native/source';
import { MarkdownParser } from '../src/lib/worker/markdown-parser';
import { recoverDiagram } from '../src/lib/worker/escaped-diagram';

const sample = readFileSync('tests/fixtures/review.puml', 'utf8');
const route = (fenceLang: string, source: string) => languageOf({
  fenceLang, source, detectedType: 'unsupported', sourceHash: 'example',
});

describe('official diagram engines', () => {
  it('forwards original syntax independently of the lightweight detector', () => {
    expect(route('uml', 'skinparam shadowing false\nA -> B')).toBe('plantuml');
    expect(route('sequence', '@startuml\nA -> B\n@enduml')).toBe('plantuml');
    expect(route('mermaid', '---\nconfig:\n  theme: forest\n---\nflowchart TB\nA')).toBe('mermaid');
    expect(route('mermaid', 'gitGraph\ncommit')).toBe('mermaid');
    expect(route('plantuml', '@startpie\n"x": 5\n@endpie')).toBeUndefined();
    expect(route('sequence', 'A -> B : hello')).toBeUndefined();
  });

  it('rewrites only trailing message colours and preserves participant overrides and skinparam', () => {
    const result = plantSource(sample);
    expect(result).toContain('SVC -[#14A896]-> AI : ⑦');
    expect(result).toContain('AI -[#14A896]-> F : ⑨');
    expect(result).toContain('as AI #E6F6F3');
    expect(result).toContain('skinparam participant {\n  BackgroundColor #E8F0FB');
    expect(plantSource(result)).toBe(result);
    expect(plantSource('A -[#blue]> B : A -> C #abc : ok')).toBe('@startuml\nA -[#blue]> B : A -> C #abc : ok\n@enduml');
  });

  it('recognises a completely escaped paste, preserving label breaks and source lines', async () => {
    const markdown = '```plantuml\n' + sample + '\n```';
    const pasted = markdown.replaceAll('`', '\\`').replaceAll('\n', '\\\n')
      .replaceAll('== 阶段', '\\== 阶段').replaceAll('~', '\\~').replace(/^  /gm, '&#x20; ');
    const { blocks } = await new MarkdownParser().parse(pasted, 1);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      kind: 'diagram', startLine: 1, endLine: pasted.split('\n').length,
      diagram: { fenceLang: 'plantuml', source: sample + '\n' },
    });
    expect(recoverDiagram(markdown)).toBe(markdown);
    const literal = '````text\n' + pasted + '\n````';
    expect(recoverDiagram(literal)).toBe(literal);
    expect(recoverDiagram(pasted.slice(0, -1))).toBe(pasted.slice(0, -1));
  });
});
