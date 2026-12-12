declare module 'virtual:diagram-frames' {
  const files: Record<'mermaid' | 'plantuml', { file: string; integrity: string }>;
  export default files;
}
