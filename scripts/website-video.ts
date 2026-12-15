// pnpm website:video: a short captioned and narrated video of the real extension
// (.output/video/ntfy-desk-demo.mp4, 1920 × 1080, H.264 and AAC), for the website and the store listings. Playwright's Chromium loads the
// E2E build (built by the package script) with the invented demo content of the screenshots
// (scripts/website-demo-content.ts), and the script plays through the inbox, a live message, sending,
// and the settings while Chromium's screencast records the extension tab. ffmpeg then adds a caption band
// under it.
//
// The pointer, the title card and the end card are drawn over the page by this script (the screencast
// shows no pointer); everything else is the extension as it runs. Desktop notifications are shown by the
// system, outside the page, so the video doesn't show them and the captions don't claim it does.
//
// The narration is spoken by VoiceStudio's local text-to-speech (its voicestudio command, on this Mac),
// with the saved voice in NTFY_DESK_VIDEO_VOICE (default demo0001, VoiceStudio's demo voice). Each clip is
// made before the recording and kept in .output/video/voice/ (named by a hash of the voice and text), and
// each scene lasts at least as long as its clip. The spoken text writes ntfy as "notify", its pronunciation.
//
// Needs Playwright's Chromium (pnpm exec playwright install chromium), openssl, ffmpeg (with libx264) and,
// for the narration, voicestudio on PATH. Run with Node 23.6+ (TypeScript type stripping). Options:
// --silent leaves the narration out; --keep-frames keeps the recorded frames in the output folder.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { CDPSession, Locator, Page } from '@playwright/test';
import { openExtension, prepareInbox, startDemo, until } from './website-demo-content.ts';

const OUTPUT = resolve('.output/video');
const VIDEO = join(OUTPUT, 'ntfy-desk-demo.mp4');
/** The extension's area in CSS pixels, recorded at twice that, and the caption band under it */
const WIDTH = 1280;
const HEIGHT = 660;
const BAND = 60;
const SCALE = 2;
/** The finished video: the recording and the band scaled by 1.5 */
const OUT_WIDTH = 1920;
const OUT_HEIGHT = 1080;
const OUT_SCALE = OUT_WIDTH / WIDTH;
const BAND_COLOUR = '#17312c';
const keepFrames = process.argv.includes('--keep-frames');
const silent = process.argv.includes('--silent');
const VOICE = process.env.NTFY_DESK_VIDEO_VOICE ?? 'demo0001';
const VOICE_FOLDER = join(OUTPUT, 'voice');
/** Seconds between a scene's start and its narration, and after the narration before the next scene */
const SPEECH_DELAY = 0.1;
const SPEECH_GAP = 0.3;

/** What the narrator says in each scene, in the order of the video */
const NARRATION = {
  intro: 'Meet Notify Desk.',
  inbox: 'It brings notify into your browser. Every topic you follow lands in one inbox, with an unread count for each.',
  live: "New messages arrive live, as soon as they're published to your server.",
  filter: 'Filter by topic. Messages can include Markdown, links, and image previews.',
  read: 'Mark messages as read or unread, or delete them.',
  send: 'To send, choose a topic. Each topic can start with its own priority and tags. Then write the title and the message.',
  sent: 'Your message goes out, and comes back to the inbox like any other.',
  settings: 'In the settings, each topic gets its own notification rule, deletion sync, and send defaults.',
  theme: 'Choose a light or a dark theme, and use it from the toolbar popup or in a full tab.',
  end: 'Notify Desk is free and open source, for notify dot S H and self-hosted servers.',
} as const;

interface Clip {
  file: string;
  /** Seconds */
  duration: number;
}

function duration(file: string): number {
  const output = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  const seconds = Number.parseFloat(output);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`No audio in ${file}`);
  return seconds;
}

/** The narration clips, made with VoiceStudio unless an earlier run left them for the same voice and text,
 * with the silence at both ends cut off (into the work folder) */
function speechClips(work: string): Map<string, Clip> {
  const clips = new Map<string, Clip>();
  if (silent) return clips;
  mkdirSync(VOICE_FOLDER, { recursive: true });
  for (const text of Object.values(NARRATION)) {
    const name = createHash('sha256').update(`${VOICE}\n${text}`).digest('hex').slice(0, 16);
    const file = join(VOICE_FOLDER, `${name}.wav`);
    if (!existsSync(file)) {
      execFileSync('voicestudio', ['speak', '--voice', VOICE, '--output', file, '--overwrite', text], {
        stdio: 'ignore',
        timeout: 600_000,
      });
    }
    const trimmed = join(work, `${name}.wav`);
    const silence = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04';
    execFileSync('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      file,
      '-af',
      `${silence},areverse,${silence},areverse`,
      trimmed,
    ]);
    clips.set(text, { file: trimmed, duration: duration(trimmed) });
  }
  return clips;
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

interface Frame {
  file: string;
  /** Seconds, on the clock of Date.now() */
  time: number;
}

/** Chromium's screencast of one page, saved as JPEG files with the time each was shown */
async function startRecording(page: Page, folder: string): Promise<{ stop: () => Promise<Frame[]> }> {
  const session: CDPSession = await page.context().newCDPSession(page);
  const frames: Frame[] = [];
  const writes: Promise<void>[] = [];
  session.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    const file = join(folder, `frame-${String(frames.length).padStart(5, '0')}.jpg`);
    frames.push({ file, time: metadata.timestamp ?? Date.now() / 1000 });
    writes.push(Promise.resolve(writeFileSync(file, Buffer.from(data, 'base64'))));
    void session.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
  });
  await session.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 92,
    maxWidth: WIDTH * SCALE,
    maxHeight: HEIGHT * SCALE,
    everyNthFrame: 1,
  });
  return {
    stop: async () => {
      await session.send('Page.stopScreencast');
      await Promise.all(writes);
      await session.detach();
      return frames;
    },
  };
}

/** The pointer and the cards, drawn over the extension's page (they aren't part of the extension) */
async function addOverlay(page: Page, iconUrl: string): Promise<void> {
  await page.evaluate((icon) => {
    const pointer = document.createElement('div');
    pointer.id = 'video-pointer';
    Object.assign(pointer.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      width: '26px',
      height: '26px',
      zIndex: '2147483647',
      pointerEvents: 'none',
      transform: 'translate(640px, 400px)',
      transition: 'transform 0.7s cubic-bezier(0.45, 0, 0.2, 1), opacity 0.3s ease',
      opacity: '0',
      filter: 'drop-shadow(0 1px 2px rgb(0 0 0 / 0.35))',
    });
    pointer.innerHTML =
      '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5v17.2l4.6-4.4 2.9 6.6 3-1.3-2.9-6.5h6.3z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const ring = document.createElement('div');
    ring.id = 'video-ring';
    Object.assign(ring.style, {
      position: 'fixed',
      left: '-18px',
      top: '-18px',
      width: '36px',
      height: '36px',
      borderRadius: '50%',
      background: 'rgb(52 136 120 / 0.35)',
      zIndex: '2147483646',
      pointerEvents: 'none',
      opacity: '0',
    });

    const card = document.createElement('div');
    card.id = 'video-card';
    Object.assign(card.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483645',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '18px',
      background: 'linear-gradient(135deg, #348878, #56bda8)',
      color: '#fff',
      fontFamily: 'Roboto, sans-serif',
      textAlign: 'center',
      transition: 'opacity 0.6s ease',
      opacity: '0',
      pointerEvents: 'none',
    });
    const image = document.createElement('img');
    image.src = icon;
    image.width = 112;
    image.height = 112;
    image.style.filter = 'drop-shadow(0 6px 18px rgb(0 0 0 / 0.25))';
    const title = document.createElement('div');
    title.id = 'video-card-title';
    Object.assign(title.style, { fontSize: '52px', fontWeight: '600', letterSpacing: '-0.5px' });
    const line = document.createElement('div');
    line.id = 'video-card-line';
    Object.assign(line.style, { fontSize: '24px', fontWeight: '400', maxWidth: '900px', lineHeight: '1.4' });
    const small = document.createElement('div');
    small.id = 'video-card-small';
    Object.assign(small.style, { fontSize: '16px', opacity: '0.85', marginTop: '10px' });
    card.append(image, title, line, small);
    document.body.append(card, ring, pointer);
  }, iconUrl);
}

async function showCard(page: Page, title: string, line: string, small: string, instant = false): Promise<void> {
  await page.evaluate(
    ({ title, line, small, instant }) => {
      const card = document.querySelector<HTMLElement>('#video-card');
      if (!card) return;
      document.querySelector('#video-card-title')!.textContent = title;
      document.querySelector('#video-card-line')!.textContent = line;
      document.querySelector('#video-card-small')!.textContent = small;
      if (instant) card.style.transition = 'none';
      card.style.opacity = '1';
      const pointer = document.querySelector<HTMLElement>('#video-pointer');
      if (pointer) pointer.style.opacity = '0';
      if (instant) requestAnimationFrame(() => (card.style.transition = 'opacity 0.6s ease'));
    },
    { title, line, small, instant },
  );
}

async function hideCard(page: Page): Promise<void> {
  await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('#video-card');
    if (card) card.style.opacity = '0';
    const pointer = document.querySelector<HTMLElement>('#video-pointer');
    if (pointer) pointer.style.opacity = '1';
  });
  // The next scene starts while the card fades out
  await pause(250);
}

/** Moves the drawn pointer to the middle of an element */
async function pointTo(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('The element to point to is not shown');
  const x = box.x + box.width / 2 - 4;
  const y = box.y + box.height / 2 - 3;
  await page.evaluate(
    ({ x, y }) => {
      const pointer = document.querySelector<HTMLElement>('#video-pointer');
      if (pointer) pointer.style.transform = `translate(${x}px, ${y}px)`;
    },
    { x, y },
  );
  await pause(800);
}

async function clickOn(page: Page, target: Locator): Promise<void> {
  await pointTo(page, target);
  const box = await target.boundingBox();
  if (box) {
    await page.evaluate(
      ({ x, y }) => {
        const ring = document.querySelector<HTMLElement>('#video-ring');
        ring?.animate(
          [
            { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 0.9 },
            { transform: `translate(${x}px, ${y}px) scale(1.3)`, opacity: 0 },
          ],
          { duration: 450, easing: 'ease-out' },
        );
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
  }
  await target.click();
  await pause(350);
}

/** One caption band, drawn with the extension's font in a page of the extension */
async function renderCaption(page: Page, text: string, file: string): Promise<void> {
  await page.evaluate(
    ({ text, colour }) => {
      const band = document.createElement('div');
      Object.assign(band.style, {
        position: 'fixed',
        inset: '0',
        zIndex: '2147483647',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: colour,
        color: '#fff',
        fontFamily: 'Roboto, sans-serif',
        fontSize: '22px',
        fontWeight: '500',
        letterSpacing: '0.1px',
      });
      band.textContent = text;
      document.body.replaceChildren(band);
    },
    { text, colour: BAND_COLOUR },
  );
  await page.evaluate(() => document.fonts.load('500 22px Roboto').then(() => undefined));
  await page.screenshot({ path: file });
}

interface Caption {
  text: string | null;
  time: number;
  /** The narration of the scene */
  speech?: string;
}

async function main(): Promise<void> {
  mkdirSync(OUTPUT, { recursive: true });
  const work = mkdtempSync(join(tmpdir(), 'ntfy-desk-video-'));
  const framesFolder = keepFrames ? join(OUTPUT, 'frames') : join(work, 'frames');
  rmSync(framesFolder, { recursive: true, force: true });
  mkdirSync(framesFolder, { recursive: true });

  const clips = speechClips(work);
  const captions: Caption[] = [];
  /** Starts a scene: its caption from now on, and its narration */
  const mark = (text: string | null, speech: string) => captions.push({ text, time: Date.now() / 1000, speech });
  /** Waits until the scene's narration has ended */
  const settle = async (gap = SPEECH_GAP) => {
    const scene = captions.at(-1);
    const clip = scene?.speech ? clips.get(scene.speech) : undefined;
    if (!scene || !clip) return;
    const wait = scene.time + SPEECH_DELAY + clip.duration + gap - Date.now() / 1000;
    if (wait > 0) await pause(wait * 1000);
  };
  let frames: Frame[] = [];
  let end = 0;
  const captionFiles = new Map<string, string>();

  const { context, id, ntfy, close } = await startDemo(SCALE);
  try {
    const page = await openExtension(context, id, '?mode=page', WIDTH, HEIGHT);
    await page.emulateMedia({ colorScheme: 'light' });
    await prepareInbox(page);
    await page.locator('#notifications-list').evaluate((list) => list.scrollTo(0, 0));
    await addOverlay(page, `chrome-extension://${id}/icon/128.png`);
    await showCard(page, 'ntfy Desk', 'Send and receive ntfy notifications in your browser', 'For Chrome and Firefox', true);
    await pause(500);

    const recording = await startRecording(page, framesFolder);
    mark(null, NARRATION.intro);
    await pause(1300);
    await settle(0.2);
    await hideCard(page);

    const topic = (name: string) => page.locator('.topic-filter-btn', { hasText: name });
    const items = page.locator('.notification-item');

    mark('Every topic in one inbox, with unread counts', NARRATION.inbox);
    await pointTo(page, topic('home-lab'));
    await pointTo(page, topic('front-door'));
    await pause(300);
    await settle();

    mark('Messages arrive live from your ntfy server', NARRATION.live);
    const list = page.locator('#notifications-list');
    await pointTo(page, items.first());
    // Without scroll anchoring the new message is seen arriving at the top, rather than the list moving to
    // keep the older ones in place
    await list.evaluate((element) => {
      element.style.overflowAnchor = 'none';
      element.scrollTo(0, 0);
    });
    const before = await items.count();
    ntfy.publish('deploys', {
      title: 'api: deployed 9b1e7c2',
      message: 'All 318 tests passed. Rolled out to 3 of 3 nodes.',
      tags: ['rocket'],
    });
    await until(async () => (await items.count()) === before + 1, 'the live message');
    await list.evaluate((element) => element.scrollTo({ top: 0, behavior: 'smooth' }));
    await pointTo(page, items.first());
    await pause(500);
    await settle();

    mark('Filter by topic. Markdown, links and image previews', NARRATION.filter);
    await clickOn(page, topic('backups'));
    await pause(1000);
    await clickOn(page, topic('home-lab'));
    await pause(900);
    await settle();

    mark('Mark messages read or unread, or delete them', NARRATION.read);
    await clickOn(page, items.filter({ hasText: 'Disk usage above 85 %' }).getByRole('button', { name: 'Mark as Read' }));
    await pause(500);
    await clickOn(page, page.locator('.topic-filter-btn', { has: page.locator('.all-topics-label') }));
    await settle();

    mark('Send to any topic. Each topic can start with its own priority and tags', NARRATION.send);
    await clickOn(page, page.locator('#topic-select'));
    await page.locator('#topic-select').selectOption('home-lab');
    await pause(400);
    await clickOn(page, page.locator('#title-input'));
    await page.locator('#title-input').pressSequentially('Router firmware 7.4 installed', { delay: 28 });
    await clickOn(page, page.locator('#message-input'));
    await page.locator('#message-input').pressSequentially('Rebooted at 21:40, all links are back up.', { delay: 22 });
    await settle(0.1);

    const sentBefore = await items.count();
    mark('What you send comes back to the inbox like any other message', NARRATION.sent);
    await clickOn(page, page.locator('#send-btn'));
    await until(async () => (await items.count()) === sentBefore + 1, 'the sent message');
    await pointTo(page, items.filter({ hasText: 'Router firmware 7.4 installed' }));
    await pause(500);
    await settle();

    mark('Per-topic notification rules, deletion sync and send defaults', NARRATION.settings);
    await clickOn(page, page.locator('#settings-btn'));
    await clickOn(page, page.getByRole('tab', { name: 'Topics', exact: true }));
    await pointTo(page, page.locator('#topic-settings-rows tr', { hasText: 'deploys' }));
    await pause(500);
    await settle();

    mark('Light and dark themes, in the toolbar popup or a tab', NARRATION.theme);
    await clickOn(page, page.getByRole('tab', { name: 'Appearance', exact: true }));
    await clickOn(page, page.locator('#theme-chips [data-theme="dark"]'));
    await pause(500);
    await clickOn(page, page.locator('#back-btn'));
    await pause(800);
    await settle();

    mark(null, NARRATION.end);
    await showCard(page, 'ntfy Desk', 'Free and open source, for ntfy.sh and self-hosted ntfy servers', 'ntfy-desk.minddevops.eu');
    await pause(2500);
    await settle(1.2);
    end = Date.now() / 1000;
    frames = await recording.stop();
    await page.close();

    // The caption bands, one image per text
    const band = await openExtension(context, id, '', WIDTH, BAND);
    for (const { text } of captions) {
      if (text && !captionFiles.has(text)) {
        const file = join(work, `caption-${captionFiles.size}.png`);
        await renderCaption(band, text, file);
        captionFiles.set(text, file);
      }
    }
  } finally {
    await close();
  }

  if (frames.length === 0) throw new Error('The screencast recorded no frames');
  const start = frames[0]!.time;
  // A constant 30 frames a second: each output frame is the last recorded frame shown by its time, as a
  // hard link, so the picture keeps the recording's timing and stays in step with the narration
  const FPS = 30;
  const sequence = join(work, 'sequence');
  mkdirSync(sequence);
  const count = Math.ceil((end - start) * FPS);
  let shown = 0;
  for (let index = 0; index < count; index++) {
    const time = start + index / FPS;
    while (shown + 1 < frames.length && frames[shown + 1]!.time <= time) shown++;
    linkSync(frames[shown]!.file, join(sequence, `${String(index).padStart(6, '0')}.jpg`));
  }

  const inputs: string[] = ['-framerate', String(FPS), '-i', join(sequence, '%06d.jpg')];
  const bandTop = HEIGHT * OUT_SCALE;
  const filters = [`[0:v]scale=${OUT_WIDTH}:${bandTop}:flags=lanczos,pad=${OUT_WIDTH}:${OUT_HEIGHT}:0:0:color=${BAND_COLOUR},setsar=1[v0]`];
  let last = 'v0';
  captions.forEach(({ text, time }, index) => {
    if (!text) return;
    const from = Math.max(time - start, 0);
    const to = (captions[index + 1]?.time ?? end) - start;
    inputs.push('-i', captionFiles.get(text)!);
    const input = inputs.filter((value) => value === '-i').length - 1;
    filters.push(`[${input}:v]scale=${OUT_WIDTH}:${OUT_HEIGHT - bandTop}[c${index}]`);
    filters.push(`[${last}][c${index}]overlay=0:${bandTop}:enable='between(t,${from.toFixed(2)},${to.toFixed(2)})'[v${index + 1}]`);
    last = `v${index + 1}`;
  });
  // The narration: each clip delayed to its scene's start, mixed, and brought to -16 LUFS
  const voices: string[] = [];
  captions.forEach(({ speech, time }, index) => {
    const clip = speech ? clips.get(speech) : undefined;
    if (!clip) return;
    inputs.push('-i', clip.file);
    const input = inputs.filter((value) => value === '-i').length - 1;
    const delay = Math.round((Math.max(time - start, 0) + SPEECH_DELAY) * 1000);
    filters.push(`[${input}:a]aresample=48000,adelay=${delay}:all=1[a${index}]`);
    voices.push(`[a${index}]`);
  });
  const audio: string[] = [];
  if (voices.length > 0) {
    filters.push(
      `${voices.join('')}amix=inputs=${voices.length}:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[audio]`,
    );
    audio.push('-map', '[audio]', '-c:a', 'aac', '-b:a', '160k', '-ac', '2');
  }
  execFileSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      ...inputs,
      '-filter_complex',
      filters.join(';'),
      '-map',
      `[${last}]`,
      ...audio,
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      VIDEO,
    ],
    { stdio: 'inherit' },
  );
  rmSync(work, { recursive: true, force: true });
  console.log(`${VIDEO}: ${(end - start).toFixed(1)} s, ${frames.length} frames`);
}

await main();
