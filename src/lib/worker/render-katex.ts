import katex from 'katex';
import { escapeMarkup } from '../core/escape';

export function renderKatex(source: string, displayMode: boolean): string {
  if (source.length > 16_384) return `<code>${escapeMarkup(source)}</code>`;
  try {
    return katex.renderToString(source, {
      displayMode,
      maxExpand: 250,
      maxSize: 32,
      strict: 'ignore',
      throwOnError: false,
      trust: false,
    });
  } catch {
    return `<code>${escapeMarkup(source)}</code>`;
  }
}
