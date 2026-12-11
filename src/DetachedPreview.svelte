<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import {
    AlignCenter, AlignJustify, AlignLeft, Crosshair, Maximize2, Monitor, Moon,
    PanelLeft, PanelRight, RotateCcw, Sun,
  } from 'lucide-svelte';
  import PreviewPane from './lib/components/PreviewPane.svelte';
  import Button from './lib/components/ui/Button.svelte';
  import type { DiagramClient } from './lib/diagrams/client';
  import {
    applyBlockPatch, channelName,
    type EditablePreviewPref, type MainToPreviewMessage, type PreviewToMainMessage,
  } from './lib/core/preview-bridge';
  import type { FootnoteEntry, ParsedBlock, ThemeMode, WorkerResponse } from './lib/core/protocol';
  import type { PreviewAlign, SyncAnchor, TextAlign } from './lib/core/scroll-sync';
  import { snapDetachedWindow, type WindowSnap } from './lib/core/window-placement';
  import type { Settings } from './lib/storage/idb';

  let { settings, systemTheme, channelId }: {
    settings: Partial<Settings>;
    systemTheme: MediaQueryList;
    channelId: string;
  } = $props();

  let preview = $state<PreviewPane>();
  let blocks = $state.raw<ParsedBlock[]>([]);
  let footnotes = $state.raw<Record<string, FootnoteEntry>>({});
  let hasMath = $state(false);
  let title = $state('独立预览');
  let docId = '';
  let displayedVersion: number | undefined;
  let themeSetting = $state<Settings['theme']>(untrack(() => settings.theme ?? 'system'));
  let systemDark = $state(untrack(() => systemTheme.matches));
  const dark = $derived(themeSetting === 'system' ? systemDark : themeSetting === 'dark');
  let prose = $state<Settings['prose']>(untrack(() => settings.prose ?? 'minimal'));
  let syncAnchor = $state<SyncAnchor>(untrack(() => settings.syncAnchor ?? 'top'));
  let followCursor = $state(untrack(() => settings.followCursor ?? true));
  let bidirectionalSync = $state(untrack(() => settings.bidirectionalSync ?? true));
  let previewAlign = $state<PreviewAlign>(untrack(() => settings.previewAlign ?? 'center'));
  let textAlign = $state<TextAlign>(untrack(() => settings.textAlign ?? 'start'));
  let connected = $state(false);
  let mainClosed = $state(false);
  let notice = $state('');
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let mathStyle: Promise<unknown> | undefined;
  let worker: Worker | undefined;
  let diagramClient: DiagramClient | undefined;
  let diagramClientLoad: Promise<DiagramClient> | undefined;
  let channel: BroadcastChannel | undefined;

  const diagrams: Pick<DiagramClient, 'render'> = {
    async render(source, theme, signal) {
      diagramClientLoad ??= import('./lib/diagrams/client').then(({ DiagramClient }) => {
        if (!worker) {
          worker = new Worker(new URL('./lib/worker/render.worker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
            if (data.type === 'DIAGRAM_RESULT') diagramClient?.receive(data);
          };
        }
        return diagramClient = new DiagramClient((request) => {
          if (!worker) throw new Error('渲染 Worker 未连接');
          worker.postMessage(request);
        });
      }).catch((error: unknown) => { diagramClientLoad = undefined; throw error; });
      const renderer = await diagramClientLoad;
      signal.throwIfAborted();
      return renderer.render(source, theme, signal);
    },
  };

  $effect.pre(() => { document.documentElement.classList.toggle('dark', dark); });
  $effect(() => { document.title = `${title} · 独立预览`; });

  function flashNotice(text: string): void {
    notice = text;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice = ''; }, 2_600);
  }

  function ensureMath(needed: boolean): void {
    hasMath = needed;
    if (!needed) return;
    void (mathStyle ??= import('katex/dist/katex.min.css')).catch(() => {
      mathStyle = undefined;
      flashNotice('数学公式样式加载失败');
    });
  }

  function sendToMain(message: PreviewToMainMessage): void {
    channel?.postMessage(message);
  }

  function updatePref(pref: EditablePreviewPref): void {
    if (pref.key === 'theme') themeSetting = pref.value;
    else if (pref.key === 'prose') prose = pref.value;
    else if (pref.key === 'syncAnchor') syncAnchor = pref.value;
    else if (pref.key === 'followCursor') followCursor = pref.value;
    else if (pref.key === 'bidirectionalSync') bidirectionalSync = pref.value;
    else if (pref.key === 'previewAlign') previewAlign = pref.value;
    else if (pref.key === 'textAlign') textAlign = pref.value;
    sendToMain({ type: 'UPDATE_PREF', pref });
  }

  async function applyAlignedScroll(line: number, anchor: SyncAnchor): Promise<void> {
    await tick();
    preview?.scrollToLine(line, anchor);
  }

  function handleMessage({ data }: MessageEvent<MainToPreviewMessage>): void {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'FULL_STATE') {
      const p = data.payload;
      connected = true;
      mainClosed = false;
      docId = p.docId;
      displayedVersion = p.docVersion;
      title = p.title;
      blocks = p.blocks;
      footnotes = p.footnotes;
      themeSetting = p.themeSetting;
      prose = p.prose;
      syncAnchor = p.syncAnchor;
      followCursor = p.followCursor;
      bidirectionalSync = p.bidirectionalSync;
      previewAlign = p.previewAlign;
      textAlign = p.textAlign;
      ensureMath(p.hasMath);
      void applyAlignedScroll(p.targetLine, p.syncAnchor);
    } else if (data.type === 'DOC_PATCH') {
      const p = data.payload;
      connected = true;
      mainClosed = false;
      if (p.docId !== docId || p.baseVersion !== displayedVersion) {
        sendToMain({ type: 'PREVIEW_READY' });
        return;
      }
      const patched = applyBlockPatch(blocks, p.blocks);
      if (patched.missing) {
        sendToMain({ type: 'PREVIEW_READY' });
        return;
      }
      displayedVersion = p.docVersion;
      title = p.title;
      blocks = patched.blocks;
      footnotes = p.footnotes;
      ensureMath(p.hasMath);
      if (p.alignLine !== undefined) void applyAlignedScroll(p.alignLine, syncAnchor);
    } else if (data.type === 'SCROLL_TO') {
      preview?.scrollToLine(data.line, data.anchor);
    } else if (data.type === 'PREFS_UPDATE') {
      const p = data.payload;
      themeSetting = p.themeSetting;
      prose = p.prose;
      syncAnchor = p.syncAnchor;
      followCursor = p.followCursor;
      bidirectionalSync = p.bidirectionalSync;
      previewAlign = p.previewAlign;
      textAlign = p.textAlign;
    } else if (data.type === 'DOC_META') {
      if (data.docId === docId) title = data.title;
    } else if (data.type === 'SNAP_WINDOW') {
      void snap(data.snap);
    } else if (data.type === 'FOCUS_PREVIEW') {
      window.focus();
    } else if (data.type === 'REATTACH') {
      window.close();
    } else if (data.type === 'MAIN_CLOSING') {
      connected = false;
      mainClosed = true;
    }
  }

  async function snap(mode: WindowSnap): Promise<void> {
    const result = await snapDetachedWindow(window, mode);
    flashNotice(result.message);
  }

  function recallToMain(): void {
    sendToMain({ type: 'PREVIEW_CLOSING' });
    window.close();
  }

  function openMainApp(): void {
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    url.searchParams.delete('channel');
    window.location.href = url.toString();
  }

  const anchors: Array<{ value: SyncAnchor; label: string }> = [
    { value: 'top', label: '顶' },
    { value: 'center', label: '中' },
    { value: 'bottom', label: '底' },
  ];
  const layouts: Array<{ value: PreviewAlign; label: string }> = [
    { value: 'left', label: '靠左' },
    { value: 'center', label: '居中' },
    { value: 'wide', label: '宽屏' },
  ];

  onMount(() => {
    const readSystemTheme = () => { systemDark = systemTheme.matches; };
    systemTheme.addEventListener('change', readSystemTheme);

    if (channelId) {
      channel = new BroadcastChannel(channelName(channelId));
      channel.onmessage = handleMessage;
      sendToMain({ type: 'PREVIEW_READY' });
    }
    const notifyClose = () => { sendToMain({ type: 'PREVIEW_CLOSING' }); };
    window.addEventListener('pagehide', notifyClose);
    window.addEventListener('beforeunload', notifyClose);

    return () => {
      clearTimeout(noticeTimer);
      window.removeEventListener('pagehide', notifyClose);
      window.removeEventListener('beforeunload', notifyClose);
      systemTheme.removeEventListener('change', readSystemTheme);
      notifyClose();
      channel?.close();
      diagramClient?.close();
      worker?.terminate();
    };
  });
</script>

<div class="detached-shell">
  <header class="app-bar detached-bar">
    <div class="toolbar-left">
      <span class="detached-conn" class:online={connected} class:closed={mainClosed}
        title={mainClosed ? '主编辑窗口已关闭' : connected ? '已连接主窗口实时同步' : '等待主窗口同步'}></span>
      <strong class="document-title" title={title}>{title}</strong>
      {#if notice}<span class="detached-notice" role="status">{notice}</span>{/if}
    </div>

    <div class="detached-controls" role="toolbar" aria-label="独立预览对齐与窗口控制">
      <Button class="detached-pill" title="立即对齐到主编辑器当前位置" onclick={() => sendToMain({ type: 'REQUEST_ALIGN' })} disabled={!connected}>
        <Crosshair size={13} /><span>立即对齐</span>
      </Button>

      <div class="view-modes compact-group" role="group" aria-label="滚动同步对齐">
        {#each anchors as option (option.value)}
          <Button class="mode-button" aria-pressed={syncAnchor === option.value}
            title={`滚动同步：${option.label}部对齐`}
            onclick={() => updatePref({ key: 'syncAnchor', value: option.value })}>{option.label}</Button>
        {/each}
      </div>

      <Button class="detached-pill" aria-pressed={followCursor}
        title="修改或移动光标时自动对齐"
        onclick={() => updatePref({ key: 'followCursor', value: !followCursor })}>跟随光标</Button>

      <span class="toolbar-divider" aria-hidden="true"></span>

      <div class="view-modes compact-group" role="group" aria-label="版面位置对齐">
        {#each layouts as option (option.value)}
          <Button class="mode-button" aria-pressed={previewAlign === option.value}
            onclick={() => updatePref({ key: 'previewAlign', value: option.value })}>{option.label}</Button>
        {/each}
      </div>

      <div class="view-modes compact-group" role="group" aria-label="正文文本对齐">
        <Button class="mode-button" aria-pressed={textAlign === 'start'} title="正文左对齐"
          onclick={() => updatePref({ key: 'textAlign', value: 'start' })}><AlignLeft size={13} /></Button>
        <Button class="mode-button" aria-pressed={textAlign === 'justify'} title="正文两端对齐"
          onclick={() => updatePref({ key: 'textAlign', value: 'justify' })}><AlignJustify size={13} /></Button>
        <Button class="mode-button" aria-pressed={textAlign === 'center'} title="正文居中对齐"
          onclick={() => updatePref({ key: 'textAlign', value: 'center' })}><AlignCenter size={13} /></Button>
      </div>

      <span class="toolbar-divider" aria-hidden="true"></span>

      <div class="bar-actions" role="group" aria-label="窗口屏幕贴靠">
        <Button class="icon-button" title="贴靠左半屏" onclick={() => void snap('left-half')}><PanelLeft size={14} /></Button>
        <Button class="icon-button" title="贴靠右半屏" onclick={() => void snap('right-half')}><PanelRight size={14} /></Button>
        <Button class="icon-button" title="铺满当前屏幕" onclick={() => void snap('maximize')}><Maximize2 size={14} /></Button>
        <Button class="detached-pill" title="移至另一块屏幕" onclick={() => void snap('other-screen')}>
          <Monitor size={13} /><span>移至副屏</span>
        </Button>
      </div>
    </div>

    <div class="toolbar-right">
      <Button class="icon-button" aria-label="切换亮暗主题" title="切换亮暗主题"
        onclick={() => updatePref({ key: 'theme', value: dark ? 'light' : 'dark' })}>
        {#if dark}<Moon size={15} />{:else}<Sun size={15} />{/if}
      </Button>
      <Button class="toolbar-export" title="关闭独立窗口并返回主窗口" onclick={recallToMain}>
        <RotateCcw size={13} /><span>收回</span>
      </Button>
    </div>
  </header>

  <main class="detached-body">
    {#if !blocks.length && !connected}
      <div class="detached-empty">
        <p>{mainClosed ? '主编辑窗口已关闭' : '正在等待主编辑窗口连接...'}</p>
        <Button class="primary-button" onclick={openMainApp}>打开主编辑器</Button>
      </div>
    {:else}
      <PreviewPane
        bind:this={preview}
        {blocks}
        notes={footnotes}
        {prose}
        {diagrams}
        theme={(dark ? 'dark' : 'light') as ThemeMode}
        {syncAnchor}
        {previewAlign}
        {textAlign}
        onScroll={(scrolledLine) => {
          if (bidirectionalSync && connected) sendToMain({ type: 'PREVIEW_SCROLL', line: scrolledLine });
        }}
        onNavigate={(targetLine) => {
          if (connected) sendToMain({ type: 'NAVIGATE_LINE', line: targetLine });
        }}
      />
    {/if}
  </main>
</div>
