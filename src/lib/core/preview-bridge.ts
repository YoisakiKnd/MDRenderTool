import type { FootnoteEntry, ParsedBlock, ThemeMode } from './protocol';
import type { PreviewAlign, SyncAnchor, TextAlign } from './scroll-sync';
import type { WindowSnap } from './window-placement';
import type { Settings } from '../storage/idb';

export const PREVIEW_CHANNEL_PREFIX = 'mdrt-preview:';

export interface PreviewSyncPrefs {
  theme: ThemeMode;
  themeSetting: Settings['theme'];
  prose: Settings['prose'];
  syncAnchor: SyncAnchor;
  followCursor: boolean;
  bidirectionalSync: boolean;
  previewAlign: PreviewAlign;
  textAlign: TextAlign;
}

export interface FullStatePayload extends PreviewSyncPrefs {
  docId: string;
  docVersion?: number;
  title: string;
  blocks: ParsedBlock[];
  footnotes: Record<string, FootnoteEntry>;
  hasMath: boolean;
  targetLine: number;
}

export interface DocPatchPayload {
  docId: string;
  baseVersion?: number;
  docVersion?: number;
  title: string;
  blocks: ParsedBlock[];
  footnotes: Record<string, FootnoteEntry>;
  hasMath: boolean;
  alignLine?: number;
}

export interface EditablePrefMap {
  theme: Settings['theme'];
  prose: Settings['prose'];
  syncAnchor: SyncAnchor;
  followCursor: boolean;
  bidirectionalSync: boolean;
  previewAlign: PreviewAlign;
  textAlign: TextAlign;
}

export type EditablePreviewPref = {
  [K in keyof EditablePrefMap]: { key: K; value: EditablePrefMap[K] };
}[keyof EditablePrefMap];

export type MainToPreviewMessage =
  | { type: 'FULL_STATE'; payload: FullStatePayload }
  | { type: 'DOC_PATCH'; payload: DocPatchPayload }
  | { type: 'SCROLL_TO'; line: number; anchor: SyncAnchor }
  | { type: 'PREFS_UPDATE'; payload: PreviewSyncPrefs }
  | { type: 'DOC_META'; docId: string; title: string }
  | { type: 'SNAP_WINDOW'; snap: WindowSnap }
  | { type: 'FOCUS_PREVIEW' }
  | { type: 'REATTACH' }
  | { type: 'MAIN_CLOSING' };

export type PreviewToMainMessage =
  | { type: 'PREVIEW_READY' }
  | { type: 'PREVIEW_SCROLL'; line: number }
  | { type: 'NAVIGATE_LINE'; line: number }
  | { type: 'REQUEST_ALIGN' }
  | { type: 'UPDATE_PREF'; pref: EditablePreviewPref }
  | { type: 'PREVIEW_CLOSING' };

export function channelName(channelId: string): string {
  return `${PREVIEW_CHANNEL_PREFIX}${channelId}`;
}

/**
 * Strip HTML from unchanged blocks when sending incremental patches across windows.
 */
export function compactBlocksForPatch(
  previous: readonly ParsedBlock[],
  next: readonly ParsedBlock[],
): ParsedBlock[] {
  const known = new Set(previous.map((block) => block.hash));
  return next.map((block) => {
    if (!known.has(block.hash)) return block;
    return { ...block, html: undefined, unchanged: true };
  });
}

/**
 * Restore unchanged blocks from the previous block snapshot on the receiving window.
 */
export function applyBlockPatch(
  previous: readonly ParsedBlock[],
  patch: readonly ParsedBlock[],
): { blocks: ParsedBlock[]; missing: boolean } {
  const lookup = new Map(previous.map((block) => [block.hash, block]));
  let missing = false;
  const blocks = patch.map((block) => {
    if (!block.unchanged) return block;
    const matched = lookup.get(block.hash);
    if (!matched) {
      missing = true;
      return block;
    }
    return { ...block, html: matched.html, diagram: matched.diagram };
  });
  return { blocks, missing };
}
