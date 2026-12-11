import type { FootnoteEntry, ParsedBlock, ThemeMode } from './protocol';
import type { WorkspacePreferences } from '../stores/app.svelte';
import {
  channelName,
  compactBlocksForPatch,
  type EditablePreviewPref,
  type FullStatePayload,
  type MainToPreviewMessage,
  type PreviewSyncPrefs,
  type PreviewToMainMessage,
} from './preview-bridge';

export interface PreviewHostState {
  docId: string;
  docVersion?: number;
  title: string;
  blocks: ParsedBlock[];
  footnotes: Record<string, FootnoteEntry>;
  hasMath: boolean;
  theme: ThemeMode;
  preferences: WorkspacePreferences;
  targetLine: number;
}

export interface PreviewWindowOptions {
  channelId: string;
  getState: () => PreviewHostState;
  onDetachedChange: (detached: boolean) => void;
  onPreviewScroll: (line: number) => void;
  onNavigate: (line: number) => void;
  onRequestAlign: () => void;
  onUpdatePref: (pref: EditablePreviewPref) => void;
}

export function buildPreviewPrefs(state: Pick<PreviewHostState, 'theme' | 'preferences'>): PreviewSyncPrefs {
  const { preferences } = state;
  return {
    theme: state.theme,
    themeSetting: preferences.theme,
    prose: preferences.prose,
    syncAnchor: preferences.syncAnchor,
    followCursor: preferences.followCursor,
    bidirectionalSync: preferences.bidirectionalSync,
    previewAlign: preferences.previewAlign,
    textAlign: preferences.textAlign,
  };
}

export class PreviewWindowController {
  private readonly options: PreviewWindowOptions;
  private channel: BroadcastChannel | undefined;
  private popup: Window | null = null;
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private lastSyncedDocId: string | undefined;
  private lastSyncedVersion: number | undefined;
  private lastBlocks: ParsedBlock[] = [];
  private detached = false;

  constructor(options: PreviewWindowOptions) {
    this.options = options;
  }

  get windowHandle(): Window | null {
    return this.popup && !this.popup.closed ? this.popup : null;
  }

  private onPageUnload = () => { this.destroy(); };

  attachPopup(popup: Window): void {
    this.popup = popup;
    const scr = window.screen as Screen & { availLeft?: number; availTop?: number };
    const w = Math.min(980, Math.max(480, Math.round(scr.availWidth * 0.48)));
    const h = Math.min(920, Math.max(540, Math.round(scr.availHeight * 0.88)));
    try {
      popup.resizeTo(w, h);
      popup.moveTo(Math.round((scr.availLeft ?? 0) + scr.availWidth - w), Math.round((scr.availTop ?? 0) + (scr.availHeight - h) / 2));
    } catch { /* Popup positioning may be restricted by the browser or tiling WM. */ }
    this.ensureChannel();
    this.setDetached(true);
    window.addEventListener('pagehide', this.onPageUnload);
    window.addEventListener('beforeunload', this.onPageUnload);
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => {
      if (this.popup?.closed) this.handleClosed();
    }, 650);
  }

  focus(): void {
    const target = this.windowHandle;
    if (!target) {
      this.handleClosed();
      return;
    }
    target.focus();
    this.post({ type: 'FOCUS_PREVIEW' });
  }

  sendFullState(): void {
    if (!this.detached) return;
    const state = this.options.getState();
    const payload: FullStatePayload = {
      ...buildPreviewPrefs(state),
      docId: state.docId,
      docVersion: state.docVersion,
      title: state.title,
      blocks: state.blocks,
      footnotes: state.footnotes,
      hasMath: state.hasMath,
      targetLine: state.targetLine,
    };
    this.lastSyncedDocId = payload.docId;
    this.lastSyncedVersion = payload.docVersion;
    this.lastBlocks = payload.blocks;
    this.post({ type: 'FULL_STATE', payload });
  }

  sendDocUpdate(alignLine?: number): void {
    if (!this.detached) return;
    const state = this.options.getState();
    if (this.lastSyncedDocId !== state.docId || this.lastSyncedVersion === undefined) {
      this.sendFullState();
      return;
    }
    const patch = compactBlocksForPatch(this.lastBlocks, state.blocks);
    const baseVersion = this.lastSyncedVersion;
    this.lastSyncedVersion = state.docVersion;
    this.lastBlocks = state.blocks;
    this.post({
      type: 'DOC_PATCH',
      payload: {
        docId: state.docId,
        baseVersion,
        docVersion: state.docVersion,
        title: state.title,
        blocks: patch,
        footnotes: state.footnotes,
        hasMath: state.hasMath,
        alignLine,
      },
    });
  }

  sendScroll(line: number): void {
    if (!this.detached) return;
    this.post({ type: 'SCROLL_TO', line, anchor: this.options.getState().preferences.syncAnchor });
  }

  sendPrefs(): void {
    if (!this.detached) return;
    this.post({ type: 'PREFS_UPDATE', payload: buildPreviewPrefs(this.options.getState()) });
  }

  sendMeta(docId: string, title: string): void {
    if (!this.detached) return;
    this.post({ type: 'DOC_META', docId, title });
  }

  recall(): void {
    this.post({ type: 'REATTACH' });
    if (this.popup && !this.popup.closed) this.popup.close();
    this.handleClosed();
  }

  destroy(): void {
    this.post({ type: 'MAIN_CLOSING' });
    this.cleanupChannel();
    this.popup = null;
    this.detached = false;
  }

  private ensureChannel(): void {
    if (this.channel) return;
    const channel = new BroadcastChannel(channelName(this.options.channelId));
    channel.onmessage = ({ data }: MessageEvent<PreviewToMainMessage>) => {
      if (!data || typeof data !== 'object') return;
      if (data.type === 'PREVIEW_READY') {
        this.setDetached(true);
        this.sendFullState();
      } else if (data.type === 'PREVIEW_SCROLL') {
        this.options.onPreviewScroll(data.line);
      } else if (data.type === 'NAVIGATE_LINE') {
        this.options.onNavigate(data.line);
      } else if (data.type === 'REQUEST_ALIGN') {
        this.options.onRequestAlign();
      } else if (data.type === 'UPDATE_PREF') {
        this.options.onUpdatePref(data.pref);
      } else if (data.type === 'PREVIEW_CLOSING') {
        this.handleClosed();
      }
    };
    this.channel = channel;
  }

  private post(message: MainToPreviewMessage): void {
    this.channel?.postMessage(message);
  }

  private setDetached(next: boolean): void {
    if (this.detached === next) return;
    this.detached = next;
    this.options.onDetachedChange(next);
  }

  private handleClosed(): void {
    this.cleanupChannel();
    this.popup = null;
    this.lastSyncedDocId = undefined;
    this.lastSyncedVersion = undefined;
    this.lastBlocks = [];
    this.setDetached(false);
  }

  private cleanupChannel(): void {
    window.removeEventListener('pagehide', this.onPageUnload);
    window.removeEventListener('beforeunload', this.onPageUnload);
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
    this.channel?.close();
    this.channel = undefined;
  }
}
