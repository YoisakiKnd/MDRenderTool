import { mount } from 'svelte';
import App from './App.svelte';
import { getSettings } from './lib/storage/idb';
import './app.css';

const target = document.getElementById('app');
if (!target) throw new Error('MDRenderTool requires its mount element');

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const params = new URLSearchParams(window.location.search);
const isDetachedPreview = params.get('view') === 'preview';
const channelId = params.get('channel') ?? '';

void getSettings().catch(() => ({})).then(async (settings) => {
  if (isDetachedPreview) {
    const { default: DetachedPreview } = await import('./DetachedPreview.svelte');
    mount(DetachedPreview, { target, props: { settings, systemTheme, channelId } });
    return;
  }
  mount(App, { target, props: { settings, systemTheme } });
});
