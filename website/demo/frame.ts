// The demo frame (/demo-frame, built from entrypoints/popup/index.html by website/vite.config.ts): ntfy Desk's
// real background and popup code in one page, with the extension APIs of ./browser.ts and the ntfy server of
// ./server.ts. Order matters: fetch is replaced and the settings saved before the background starts, and the
// popup starts once the background has synced, as when the toolbar button is clicked on a running browser.

// The popup's stylesheet with the page, not with main.ts: the page would show unstyled until then
import '@/assets/styles.css';
import { browser } from './browser';
import { demoFetch, publishSample, seedServer, simulateLatency } from './server';
import { LIVE_MESSAGE, SYNC_SETTINGS } from './sample';

// Every request of the extension's code goes to the demo's server; no other address answers
window.fetch = demoFetch;

/**
 * Always the toolbar popup, 800 × 600 as in the browser. A frame narrower than that (a phone; the home page keeps
 * it at 4:3) shows the same popup scaled down, rather than another layout.
 */
function fitPopup(): void {
  const scale = Math.min(1, window.innerWidth / 800);
  if (scale < 1) document.documentElement.style.setProperty('zoom', String(scale));
  else document.documentElement.style.removeProperty('zoom');
}
fitPopup();
window.addEventListener('resize', fitPopup);

async function start(): Promise<void> {
  const readIds = seedServer();
  await browser.storage.sync.set(SYNC_SETTINGS);

  // The real background: receiver, desktop notifications, the popup's read, delete and draft requests
  Object.assign(globalThis, { defineBackground: (main: () => void) => ({ main }) });
  const { default: background } = (await import('@/entrypoints/background')) as unknown as { default: { main: () => void } };
  background.main();
  // A fresh browser start: clears drafts and queued attachments left by an earlier visit (IndexedDB)
  for (const listener of browser.runtime.onStartup.listeners) listener();
  for (const listener of browser.runtime.onInstalled.listeners) listener();

  // The first sync stores the sample inbox silently; some of it has been read already
  await browser.runtime.sendMessage({ action: 'sync' });
  await browser.runtime.sendMessage({ action: 'setRead', ids: readIds, read: true });

  await import('@/entrypoints/popup/main');
  // From now on as over a network: the Send button and the inbox show their progress for a moment
  simulateLatency();

  // A new message while the visitor looks: it arrives over the live subscription, with its notification
  const { afterSeconds, ...live } = LIVE_MESSAGE;
  setTimeout(() => publishSample(live), afterSeconds * 1000);
}

void start();
