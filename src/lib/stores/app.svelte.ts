import type { PreviewAlign, SyncAnchor, TextAlign } from '../core/scroll-sync';
import type { Settings } from '../storage/idb';

export type ViewMode = 'editor' | 'split' | 'preview';

export class WorkspacePreferences {
  theme = $state<Settings['theme']>('system');
  prose = $state<Settings['prose']>('minimal');
  mode = $state<ViewMode>('split');
  sidebar = $state(true);
  split = $state(50);
  focus = $state(false);
  syncAnchor = $state<SyncAnchor>('top');
  followCursor = $state(true);
  bidirectionalSync = $state(true);
  previewAlign = $state<PreviewAlign>('center');
  textAlign = $state<TextAlign>('start');

  constructor(settings: Partial<Settings>) {
    this.theme = settings.theme ?? this.theme;
    this.prose = settings.prose ?? this.prose;
    this.mode = settings.mode ?? this.mode;
    this.sidebar = settings.sidebar ?? this.sidebar;
    this.split = settings.split ?? this.split;
    this.syncAnchor = settings.syncAnchor ?? this.syncAnchor;
    this.followCursor = settings.followCursor ?? this.followCursor;
    this.bidirectionalSync = settings.bidirectionalSync ?? this.bidirectionalSync;
    this.previewAlign = settings.previewAlign ?? this.previewAlign;
    this.textAlign = settings.textAlign ?? this.textAlign;
  }
}
