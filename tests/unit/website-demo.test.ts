// The website demo's stand-ins: its ntfy server (website/demo/server.ts), which replaces fetch in the demo frame,
// answers the extension's requests as ntfy does and no other address answers at all; its extension APIs
// (website/demo/browser.ts) cover every API the extension's code calls.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { encodeHeaderValue, getNotifications, parseMessageJson, readLines, sendNotification } from '@/utils/ntfy';
import { browser as demoBrowser } from '@/website/demo/browser';
import { demoFetch, publishSample } from '@/website/demo/server';
import { SERVER_URL } from '@/website/demo/sample';

const server = { apiUrl: SERVER_URL, accessToken: '' };

describe('website demo server', () => {
  it('refuses every other address, like a network error', async () => {
    for (const url of ['https://ntfy.sh/topic', 'http://ntfy.example.com/topic', 'https://ntfy.example.com.evil.example/x', '/demo']) {
      await expect(demoFetch(new URL(url, 'https://ntfy-desk.minddevops.eu'), { method: 'POST', body: 'x' })).rejects.toBeInstanceOf(
        TypeError,
      );
    }
  });

  it("receives what the extension publishes, and the extension's polls read it back", async () => {
    vi.stubGlobal('fetch', demoFetch);
    const response = await sendNotification(server, 'demo-publish', {
      title: 'Zürich: backup done',
      message: 'Two lines\nof text',
      priority: 4,
      tags: 'floppy_disk,white_check_mark',
      click: 'https://backup.example.com/',
      markdown: true,
    });
    const published = parseMessageJson((await response.text()).trim(), Number.MAX_SAFE_INTEGER);
    expect(published).toMatchObject({
      topic: 'demo-publish',
      title: 'Zürich: backup done',
      message: 'Two lines\nof text',
      priority: 4,
      tags: ['floppy_disk', 'white_check_mark'],
      click: 'https://backup.example.com/',
      content_type: 'text/markdown',
    });
    const { events } = await getNotifications(server, 'demo-publish', 'all');
    expect(events.map(({ id }) => id)).toEqual([published!.id]);
    expect(encodeHeaderValue('Zürich')).toMatch(/^=\?utf-8\?B\?/);
  });

  it('holds a delayed message back and refuses a delay ntfy would refuse', async () => {
    vi.stubGlobal('fetch', demoFetch);
    const response = await sendNotification(server, 'demo-delay', { message: 'later', delay: '30m' });
    const { time } = parseMessageJson((await response.text()).trim(), Number.MAX_SAFE_INTEGER)!;
    expect(time).toBeGreaterThanOrEqual(Math.floor(Date.now() / 1000) + 30 * 60 - 1);
    expect((await getNotifications(server, 'demo-delay', 'all')).events).toEqual([]);
    await expect(sendNotification(server, 'demo-delay', { message: 'soon', delay: '5s' })).rejects.toThrow(
      /^HTTP 400: invalid delay parameter: too small/,
    );
    await expect(sendNotification(server, 'demo-delay', { message: '?', delay: 'whenever' })).rejects.toThrow(/^HTTP 400: invalid delay/);
  });

  it('streams new messages of the subscribed topics until the subscription is closed', async () => {
    const controller = new AbortController();
    const response = await demoFetch(`${SERVER_URL}/demo-a,demo-b/json`, { signal: controller.signal });
    const events: string[] = [];
    const reading = readLines(response.body!, (line) => {
      const event = JSON.parse(line) as { event: string; topic: string; title?: string };
      events.push(`${event.event}:${event.topic}${event.title ? `:${event.title}` : ''}`);
      if (event.event === 'message' && event.topic === 'demo-b') controller.abort();
    }).catch(() => 'closed');
    publishSample({ topic: 'demo-c', title: 'other topic', message: '' });
    publishSample({ topic: 'demo-a', title: 'first', message: '' });
    publishSample({ topic: 'demo-b', title: 'second', message: '' });
    expect(await reading).toBe('closed');
    expect(events).toEqual(['open:demo-a,demo-b', 'message:demo-a:first', 'message:demo-b:second']);
  });
});

describe('website demo extension APIs', () => {
  it('has every extension API the popup and the background call', () => {
    const files = ['entrypoints', 'utils'].flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.ts'))
        .map((name) => join(folder, name)),
    );
    const used = new Set(
      files.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\bbrowser((?:\.[a-zA-Z]+){2,3})/g)].map((match) => match[1]!)),
    );
    expect(used.size).toBeGreaterThan(40);
    const missing = [...used].filter((path) => {
      let value: unknown = demoBrowser;
      for (const name of path.slice(1).split('.')) value = (value as Record<string, unknown> | undefined)?.[name];
      return value === undefined;
    });
    expect(missing, 'add these to website/demo/browser.ts').toEqual([]);
  });
});
