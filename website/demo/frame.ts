// The demo frame (/demo-frame, built from entrypoints/popup/index.html by website/vite.config.ts): ntfy Desk's
// real background and popup code in one page, with the extension APIs of ./browser.ts and the ntfy server of
// ./server.ts. Order matters: fetch is replaced and the settings saved before the background starts, and the
// popup starts once the background has synced, as when the toolbar button is clicked on a running browser.

import { browser } from './browser';
import { demoFetch, publishSample, seedServer } from './server';
import { LIVE_MESSAGE, SYNC_SETTINGS } from './sample';

// Every request of the extension's code goes to the demo's server; no other address answers
window.fetch = demoFetch;

/** Below the toolbar popup's width, the frame shows the extension's tab view, which fits any width */
if (window.innerWidth < 800) {
  const url = new URL(location.href);
  url.searchParams.set('mode', 'page');
  history.replaceState(null, '', url);
}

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

  // A new message while the visitor looks: it arrives over the live subscription, with its notification
  const { afterSeconds, ...live } = LIVE_MESSAGE;
  setTimeout(() => publishSample(live), afterSeconds * 1000);
}

void start();
