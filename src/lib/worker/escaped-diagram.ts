// Rich-text clipboard exports can escape both fences and every line break.
// Limit recovery to complete, consistently escaped PlantUML blocks. Leave
// ordinary Markdown, intentional line continuations and label \n intact.
export function recoverDiagram(text: string): string {
  const lines = text.split('\n');
  const fence = '\\`'.repeat(3);
  let literal: RegExp | undefined;
  for (let i = 0; i < lines.length; i++) {
    if (literal) {
      if (literal.test(lines[i])) literal = undefined;
      continue;
    }
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(lines[i])?.[1];
    if (marker) {
      literal = new RegExp('^ {0,3}' + marker[0] + '{' + marker.length + ',}[ \\t]*$');
      continue;
    }
    if (!lines[i].startsWith(fence)) continue;
    const lang = lines[i].slice(fence.length, -1);
    if (!lines[i].endsWith('\\') || !/^(?:plantuml|puml|uml)$/i.test(lang) || !/^@startuml\b/i.test(lines[i + 1])) continue;
    let end = i + 1;
    while (lines[end]?.endsWith('\\') && end - i <= 1201) end++;
    if (lines[end]?.trimEnd() !== fence || !/^@enduml\s*\\$/i.test(lines[end - 1] === '\\' ? lines[end - 2] : lines[end - 1])) continue;
    lines[i] = '```' + lang;
    for (let row = i + 1; row < end; row++) {
      lines[row] = lines[row].slice(0, -1).replace(/^\\==/, '==').replace(/^&#x20;/i, ' ').replaceAll('\\~', '~');
    }
    lines[end] = '```';
    i = end;
  }
  return lines.join('\n');
}
