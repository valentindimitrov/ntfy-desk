// pnpm website:screenshots: the website's screenshots (website/media/*.webp and their sizes in shots.json;
// the package script then writes their smaller copies with scripts/website-image-sizes.ts), taken from the real
// extension. Playwright's Chromium loads the E2E build (.output/chrome-mv3-e2e, built by the package
// script) and talks to the test ntfy server of the end-to-end tests, filled with invented content
// (scripts/website-demo-content.ts).
//
// Needs Playwright's Chromium (pnpm exec playwright install chromium), openssl and ImageMagick
// (magick) on PATH. Run with Node 23.6+ (TypeScript type stripping). Options: --keep-png keeps the raw
// captures next to the WebP files.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { openExtension, PAGE_TITLE, PAGE_URL, prepareInbox, startDemo, until } from './website-demo-content.ts';

const MEDIA = resolve('website/media');
const SCHEMES = ['light', 'dark'] as const;
const SCALE = 2;
const keepPng = process.argv.includes('--keep-png');

const shots: string[] = [];
/** Size of each view in CSS pixels (the files have twice as many), for the width and height in the pages */
const sizes: Record<string, { width: number; height: number }> = {};

/** One view in both colour schemes: the page, or one element of it */
async function capture(page: Page, name: string, target: string | null): Promise<void> {
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(150);
    const path = join(MEDIA, `${name}-${scheme}.png`);
    if (target) await page.locator(target).screenshot({ path, animations: 'disabled' });
    else await page.screenshot({ path, animations: 'disabled' });
    shots.push(path);
    // PNG: width and height are the two 32-bit numbers after the IHDR chunk name
    const header = readFileSync(path);
    sizes[name] = { width: header.readUInt32BE(16) / SCALE, height: header.readUInt32BE(20) / SCALE };
  }
}

async function main(): Promise<void> {
  mkdirSync(MEDIA, { recursive: true });
  const { context, worker, id, close } = await startDemo(SCALE);
  try {
    const page = await openExtension(context, id, '?mode=page', 1280, 800);
    await prepareInbox(page);
    const toTop = () => page.locator('#notifications-list').evaluate((list) => list.scrollTo(0, 0));

    // Home, top: inbox and Send form side by side, with a message being written
    await page.locator('#topic-select').selectOption('home-lab');
    await page.locator('#title-input').fill('Router firmware 7.4 installed');
    await page.locator('#message-input').fill('Rebooted at 21:40, all links are back up.');
    await page.locator('#title-input').blur();
    await toTop();
    await capture(page, 'overview', null);

    // The same view with the Appearance setting Topic list: Above the inbox, at a width where it is
    // otherwise beside it (the extension tab moves it above by itself below 960 px)
    await worker.evaluate(() => chrome.storage.sync.set({ topicLayout: 'top' }));
    await until(() => page.evaluate(() => document.body.dataset.topicLayout === 'top'), 'the topic list above the inbox');
    await page.setViewportSize({ width: 1100, height: 760 });
    await toTop();
    await capture(page, 'topics-above', null);
    await worker.evaluate(() => chrome.storage.sync.set({ topicLayout: 'side' }));
    await until(() => page.evaluate(() => document.body.dataset.topicLayout === 'side'), 'the topic list beside the inbox');

    // The inbox alone: Send collapsed to its rail, a taller window
    await page.locator('#send-section > summary').click();
    await page.setViewportSize({ width: 860, height: 940 });
    await toTop();
    await capture(page, 'inbox', null);

    // The Send form with every option in use, and two queued files
    await worker.evaluate(() => {
      const background = globalThis as unknown as { __ntfyAddPickedFiles: (files: File[]) => Promise<void> };
      return background.__ntfyAddPickedFiles([
        new File(['time,value\n'.repeat(4000)], 'ups-load.csv', { type: 'text/csv' }),
        new File(['Mains restored\n'.repeat(900)], 'ups-events.log', { type: 'text/plain' }),
      ]);
    });
    await page.locator('#send-section > summary').click();
    await page.setViewportSize({ width: 1280, height: 1010 });
    await page.locator('#title-input').fill('UPS battery test passed');
    await page.locator('#message-input').fill('**Runtime 41 min** at 35 % load.\nNext test in 90 days.');
    await until(async () => (await page.locator('#file-preview').textContent())?.includes('ups-events.log') ?? false, 'the queued files');
    await page.locator('#zip-checkbox').check();
    await page.locator('#more-options > summary').click();
    await page.locator('#click-input').fill('https://status.example.com/ups');
    await page.locator('#markdown-checkbox').check();
    await page.locator('#delay-select').selectOption('30m');
    await page.locator('#click-input').blur();
    await capture(page, 'send', '#send-section');

    // Settings: the server, the topic table (sync, notification rule, send defaults), shortcuts and backup
    await page.locator('#settings-btn').click();
    for (const [tab, name, height] of [
      ['Server', 'settings-server', 580],
      ['Topics', 'settings-topics', 680],
      ['More', 'settings-more', 500],
    ] as const) {
      await page.setViewportSize({ width: 920, height });
      await page.getByRole('tab', { name: tab, exact: true }).click();
      await page.getByRole('tabpanel', { name: tab, exact: true }).waitFor();
      // Deletion sync is chosen in the table but not applied: applying it asks for access to the server
      // in a browser prompt, which this script can't answer
      if (tab === 'Topics')
        await page
          .locator('#topic-settings-rows tr', { hasText: 'deploys' })
          .locator('select')
          .first()
          .selectOption({ label: 'Sync server deletions' });
      await capture(page, name, null);
    }
    await page.close();

    // The real "Send this page to ntfy" command (the handler the keyboard shortcut calls), run for
    // the demo page; the capture shows what it delivered to the inbox
    await worker.evaluate(() => chrome.storage.sync.set({ lastTopic: 'reading-list' }));
    const article = await context.newPage();
    await article.goto(PAGE_URL);
    await worker.evaluate(
      (tab) =>
        (globalThis as unknown as { __ntfyRunCommand: (command: string, tab: unknown) => Promise<void> }).__ntfyRunCommand(
          'send-page',
          tab,
        ),
      { id: 1, url: PAGE_URL, title: PAGE_TITLE },
    );
    await article.close();
    const sent = await openExtension(context, id, '?mode=page&topic=reading-list', 860, 290);
    await until(async () => (await sent.locator('.notification-item').count()) === 1, 'the sent page');
    await sent.locator('#send-section > summary').click();
    await capture(sent, 'sent-page', null);
  } finally {
    await close();
  }

  for (const png of shots) {
    execFileSync('magick', [png, '-strip', '-quality', '86', '-define', 'webp:method=6', png.replace(/\.png$/, '.webp')]);
    if (!keepPng) rmSync(png);
  }
  writeFileSync(join(MEDIA, 'shots.json'), `${JSON.stringify(sizes, null, 2)}\n`);
  console.log(`${shots.length} screenshots in website/media`);
}

await main();
