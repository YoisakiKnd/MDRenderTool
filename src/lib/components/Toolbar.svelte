<script lang="ts">
  import type { ViewMode } from '../stores/app.svelte';

  let {
    mode, setMode, sidebar, toggleSidebar, dark, toggleTheme, title, dirty, open, save,
    preferences, exportFile, focus, toggleFocus, detached, openDetached, recallDetached, alignment, alignNow,
  }: {
    mode: ViewMode; setMode: (mode: ViewMode) => void; sidebar: boolean; toggleSidebar: () => void; dark: boolean;
    toggleTheme: () => void; title: string; dirty: boolean; open: () => void; save: () => void; preferences: () => void; exportFile: () => void;
    focus: boolean; toggleFocus: () => void;
    detached: boolean; openDetached: () => void; recallDetached: () => void; alignment: () => void; alignNow: () => void;
  } = $props();

  const modes = [
    { value: 'editor', title: '编辑', icon: 'pen' },
    { value: 'split', title: '双栏', icon: 'split' },
    { value: 'preview', title: '预览', icon: 'preview' },
  ] as const;
  const icons: Record<string, string> = {
    sidebar: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18',
    open: 'm6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2',
    save: 'M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7M7 3v4a1 1 0 0 0 1 1h7',
    pen: 'M12 20h9M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854Z',
    split: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM12 3v18',
    preview: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8',
    detach: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
    alignNow: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 2v4M12 18v4M2 12h4M18 12h4',
    recall: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
    align: 'M17 12H7M19 18H5M21 6H3',
    type: 'M4 7V4h16v3M9 20h6M12 4v16',
    moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
    sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2M12 20v2m-7.07-15.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41m12.73-12.73-1.41 1.41',
    focus: 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM3 7V5a2 2 0 0 1 2-2h2m10 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2',
    export: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  };
</script>

{#snippet glyph(name: string)}
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={icons[name]} />
  </svg>
{/snippet}

{#snippet iconBtn(icon: string, tip: string, onclick: () => void, cls = '', pressed?: boolean)}
  <button type="button" class={'ui-button icon-button ' + cls} aria-label={tip} title={tip} aria-pressed={pressed} {onclick}>
    {@render glyph(icon)}
  </button>
{/snippet}

<header class="app-bar workspace-toolbar">
  <div class="toolbar-left">
    <div class="bar-actions document-heading">
      {@render iconBtn('sidebar', '切换侧栏 (⌘\\)', toggleSidebar, 'sidebar-toggle', sidebar)}
      <strong class="document-title" title={title}>{title}</strong>
      {#if dirty}<span class="unsaved-dot" title="草稿有未保存的修改" aria-label="草稿有未保存的修改"></span>{/if}
    </div>
    <span class="toolbar-divider" aria-hidden="true"></span>
    <div class="bar-actions file-actions">
      <button type="button" class="ui-button" title="打开本地文件 (⌘O)" onclick={open}>{@render glyph('open')}<span>打开</span></button>
      <button type="button" class="ui-button" title="保存 Markdown 文件 (⌘S)" onclick={save}>{@render glyph('save')}<span>保存</span></button>
    </div>
  </div>

  <div class="toolbar-center">
    <div class="view-modes" role="group" aria-label="视图模式">
      {#each modes as option (option.value)}
        <button type="button" class="ui-button mode-button" aria-pressed={!detached && mode === option.value} onclick={() => setMode(option.value)}>
          {@render glyph(option.icon)}<span>{option.title}</span>
        </button>
      {/each}
    </div>
    {#if detached}
      <button type="button" class="ui-button detached-badge" title="聚焦独立预览窗口" onclick={openDetached}>
        {@render glyph('detach')}<span>独立中</span>
      </button>
      {@render iconBtn('alignNow', '立即对齐独立预览', alignNow)}
      {@render iconBtn('recall', '收回独立预览', recallDetached)}
    {:else}
      {@render iconBtn('detach', '在独立窗口打开预览', openDetached)}
    {/if}
  </div>

  <div class="toolbar-right">
    <div class="bar-actions preferences-actions">
      {@render iconBtn('align', '对齐与多屏设置', alignment)}
      {@render iconBtn('type', '阅读排版', preferences)}
      {@render iconBtn(dark ? 'moon' : 'sun', '切换亮暗主题', toggleTheme)}
      {@render iconBtn('focus', '专注模式', toggleFocus, 'focus-toggle', focus)}
    </div>
    <span class="toolbar-divider" aria-hidden="true"></span>
    <button type="button" class="ui-button toolbar-export" title="导出文档 (⌘E)" onclick={exportFile}>
      {@render glyph('export')}<span>导出</span>
    </button>
  </div>
</header>
