<script lang="ts">
  import { onMount } from 'svelte';
  import { AlignCenter, AlignJustify, AlignLeft, Crosshair, ExternalLink, Maximize2, Monitor, PanelLeft, PanelRight, X } from 'lucide-svelte';
  import type { PreviewAlign, SyncAnchor, TextAlign } from '../core/scroll-sync';
  import type { EditablePrefMap } from '../core/preview-bridge';
  import { snapDetachedWindow, type WindowSnap } from '../core/window-placement';
  import type { WorkspacePreferences } from '../stores/app.svelte';
  import Button from './ui/Button.svelte';

  let {
    preferences,
    detached,
    getDetachedWindow,
    onSetPref,
    onAlignNow,
    onStatus,
    onDetachOrFocus,
    onRecall,
    onClose,
  }: {
    preferences: WorkspacePreferences;
    detached: boolean;
    getDetachedWindow: () => Window | null | undefined;
    onSetPref: <K extends keyof EditablePrefMap>(key: K, value: EditablePrefMap[K]) => void;
    onAlignNow: () => void;
    onStatus: (message: string) => void;
    onDetachOrFocus: () => void;
    onRecall: () => void;
    onClose: () => void;
  } = $props();

  async function snap(mode: WindowSnap): Promise<void> {
    const target = getDetachedWindow();
    if (!target) return;
    const result = await snapDetachedWindow(window, mode, target);
    onStatus(result.message);
  }

  let dialog: HTMLDialogElement;

  const anchorOptions: Array<{ value: SyncAnchor; label: string }> = [
    { value: 'top', label: '顶部对齐' },
    { value: 'center', label: '居中对齐' },
    { value: 'bottom', label: '底部对齐' },
  ];

  const previewAlignOptions: Array<{ value: PreviewAlign; label: string }> = [
    { value: 'left', label: '靠左贴近' },
    { value: 'center', label: '居中阅读' },
    { value: 'wide', label: '宽屏铺满' },
  ];

  const textAlignOptions: Array<{ value: TextAlign; label: string; icon: typeof AlignLeft }> = [
    { value: 'start', label: '左对齐', icon: AlignLeft },
    { value: 'justify', label: '两端对齐', icon: AlignJustify },
    { value: 'center', label: '居中', icon: AlignCenter },
  ];

  onMount(() => {
    dialog.showModal();
    return () => dialog.close();
  });
</script>

<dialog class="workspace-dialog alignment-dialog" bind:this={dialog} aria-label="对齐与独立预览设置" oncancel={onClose}>
  <div class="sheet-header">
    <h2 class="dialog-title">对齐与多屏预览</h2>
    <Button class="icon-button" aria-label="关闭" onclick={onClose}><X size={15} /></Button>
  </div>
  <div class="sheet-body">
    <div class="field-group">
      <div class="field-header">
        <span class="field-label">滚动同步对齐基准</span>
        <Button class="align-now-pill" onclick={onAlignNow}><Crosshair size={13} /><span>立即对齐一次</span></Button>
      </div>
      <div class="option-grid" role="group" aria-label="滚动同步对齐基准">
        {#each anchorOptions as option (option.value)}
          <button type="button" class="option-pill" aria-pressed={preferences.syncAnchor === option.value} onclick={() => onSetPref('syncAnchor', option.value)}>
            {option.label}
          </button>
        {/each}
      </div>
    </div>

    <div class="field-group toggle-stack">
      <label class="toggle-row">
        <span>修改或移动光标时自动对齐预览</span>
        <input type="checkbox" checked={preferences.followCursor} onchange={(event) => onSetPref('followCursor', event.currentTarget.checked)} />
      </label>
      <label class="toggle-row">
        <span>预览滚动反向同步主编辑器</span>
        <input type="checkbox" checked={preferences.bidirectionalSync} onchange={(event) => onSetPref('bidirectionalSync', event.currentTarget.checked)} />
      </label>
    </div>

    <div class="field-group">
      <span class="field-label">预览版面位置</span>
      <div class="option-grid" role="group" aria-label="预览版面位置">
        {#each previewAlignOptions as option (option.value)}
          <button type="button" class="option-pill" aria-pressed={preferences.previewAlign === option.value} onclick={() => onSetPref('previewAlign', option.value)}>
            {option.label}
          </button>
        {/each}
      </div>
    </div>

    <div class="field-group">
      <span class="field-label">正文文本对齐</span>
      <div class="option-grid" role="group" aria-label="正文文本对齐">
        {#each textAlignOptions as option (option.value)}
          <button type="button" class="option-pill icon-pill" aria-pressed={preferences.textAlign === option.value} onclick={() => onSetPref('textAlign', option.value)}>
            <option.icon size={13} aria-hidden="true" /><span>{option.label}</span>
          </button>
        {/each}
      </div>
    </div>

    <div class="field-group">
      <div class="field-header">
        <span class="field-label">独立预览窗口</span>
        {#if detached}
          <div class="inline-actions">
            <Button class="align-now-pill" onclick={onDetachOrFocus}><ExternalLink size={13} /><span>聚焦</span></Button>
            <Button class="align-now-pill" onclick={onRecall}><span>收回主窗口</span></Button>
          </div>
        {:else}
          <Button class="align-now-pill" onclick={onDetachOrFocus}><ExternalLink size={13} /><span>弹出独立窗口</span></Button>
        {/if}
      </div>
      <div class="snap-grid" role="group" aria-label="独立窗口屏幕贴靠">
        <Button class="snap-button" disabled={!detached} onclick={() => void snap('left-half')}>
          <PanelLeft size={13} /><span>左半屏</span>
        </Button>
        <Button class="snap-button" disabled={!detached} onclick={() => void snap('right-half')}>
          <PanelRight size={13} /><span>右半屏</span>
        </Button>
        <Button class="snap-button" disabled={!detached} onclick={() => void snap('maximize')}>
          <Maximize2 size={13} /><span>铺满屏幕</span>
        </Button>
        <Button class="snap-button" disabled={!detached} onclick={() => void snap('other-screen')}>
          <Monitor size={13} /><span>移至另一屏</span>
        </Button>
      </div>
    </div>
  </div>
  <div class="sheet-footer">
    <Button class="primary-button" onclick={onClose}>完成</Button>
  </div>
</dialog>
