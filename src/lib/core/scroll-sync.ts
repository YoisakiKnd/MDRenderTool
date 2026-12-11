import type { FenwickTree } from './fenwick';

export type SyncAnchor = 'top' | 'center' | 'bottom';
export type PreviewAlign = 'center' | 'left' | 'wide';
export type TextAlign = 'start' | 'justify' | 'center';

export interface SourceRange {
  startLine: number;
  endLine: number;
}

export const anchorRatio = (anchor: SyncAnchor): number => (anchor === 'center' ? 0.45 : anchor === 'bottom' ? 0.85 : 0);

export function indexAtLine<T extends SourceRange>(blocks: readonly T[], line: number): number {
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (blocks[middle].startLine <= line) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

export function offsetAtLine(blocks: readonly SourceRange[], heights: FenwickTree, line: number): number {
  if (!blocks.length) return 0;
  const index = indexAtLine(blocks, line);
  const block = blocks[index];
  const top = heights.prefixSum(index);
  const height = heights.prefixSum(index + 1) - top;
  const progress = (line - block.startLine) / Math.max(1, block.endLine - block.startLine + 1);
  return top + height * Math.max(0, Math.min(progress, 1));
}

export function scrollTopForLine(
  blocks: readonly SourceRange[],
  heights: FenwickTree,
  line: number,
  viewportHeight: number,
  anchor: SyncAnchor = 'top',
): number {
  if (!blocks.length) return 0;
  const target = offsetAtLine(blocks, heights, line) - Math.max(0, viewportHeight) * anchorRatio(anchor);
  const maxScroll = Math.max(0, heights.totalHeight() - Math.max(0, viewportHeight));
  return Math.max(0, Math.min(target, maxScroll));
}

export function lineAtOffset(blocks: readonly SourceRange[], heights: FenwickTree, offset: number): number {
  const index = heights.findIndexByOffset(offset);
  if (index < 0) return 1;
  const block = blocks[index];
  const top = heights.prefixSum(index);
  const height = heights.prefixSum(index + 1) - top;
  const progress = Math.max(0, Math.min((offset - top) / Math.max(height, 1), 1));
  return block.startLine + progress * (block.endLine - block.startLine + 1);
}

export function lineAtViewport(
  blocks: readonly SourceRange[],
  heights: FenwickTree,
  scrollTop: number,
  viewportHeight: number,
  anchor: SyncAnchor = 'top',
): number {
  if (!blocks.length) return 1;
  const total = heights.totalHeight();
  const maxScroll = Math.max(0, total - Math.max(0, viewportHeight));
  if (scrollTop <= 1) return lineAtOffset(blocks, heights, 0);
  if (maxScroll > 0 && scrollTop >= maxScroll - 1) return lineAtOffset(blocks, heights, total);
  return lineAtOffset(blocks, heights, scrollTop + Math.max(0, viewportHeight) * anchorRatio(anchor));
}

export function visibleWindow(heights: FenwickTree, scrollTop: number, viewportHeight: number): [number, number] {
  if (!heights.size) return [0, 0];
  const first = heights.findIndexByOffset(scrollTop);
  const last = heights.findIndexByOffset(scrollTop + viewportHeight);
  const start = Math.max(0, first - Math.min(10, Math.floor((59 - Math.min(59, last - first)) / 2)));
  return [start, Math.min(heights.size, start + 60, last + 11)];
}

export class ScrollSync {
  private source: 'editor' | 'preview' | undefined;
  private until = 0;

  accept(source: 'editor' | 'preview', now = performance.now()): boolean {
    if (this.source !== source && now < this.until) return false;
    this.source = source;
    this.until = now + 150;
    return true;
  }

  reset(): void {
    this.until = 0;
  }
}
