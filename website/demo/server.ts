// The demo's ntfy server, inside the page: the website's demo replaces fetch with demoFetch, so the
// extension's own requests (utils/ntfy.ts) reach this instead of the network. It answers as ntfy does
// where the extension depends on it: GET /<topic>/auth, polls (GET /<topic>/json?poll=1&since=), the JSON
// stream of a subscription (GET /<topics>/json), publishing (POST /<topic>, with an attachment, a click URL,
// Markdown and a delay) and deleting a sequence (DELETE /<topic>/<sequence>). Every other address fails
// like an unreachable host: nothing leaves the page (the frame's Content-Security-Policy also allows no
// connection at all).

import { MESSAGES, SERVER_URL, type SampleMessage } from './sample';

const ORIGIN = new URL(SERVER_URL).origin;

interface ServerMessage {
  id: string;
  time: number;
  expires?: number;
  event: 'message' | 'message_delete' | 'open' | 'keepalive';
  topic: string;
  sequence_id?: string;
  title?: string;
  message?: string;
  priority?: number;
  tags?: string[];
  click?: string;
  content_type?: string;
  actions?: SampleMessage['actions'];
  attachment?: { name: string; type?: string; size: number; expires: number; url: string };
}

interface Subscription {
  topics: string[];
  controller: ReadableStreamDefaultController<Uint8Array>;
}

/** The cache, oldest first; ntfy replays it in this order */
const cache: ServerMessage[] = [];
const subscriptions = new Set<Subscription>();
const encoder = new TextEncoder();
/** No delay while the demo starts, so the popup shows its content at once; then simulateLatency() */
let latency = 0;
const now = () => Math.floor(Date.now() / 1000);
/** ntfy keeps messages and attachments 12 hours by default */
const CACHE_DURATION = 12 * 60 * 60;
/** ntfy's limits for X-Delay */
const MIN_DELAY = 10;
const MAX_DELAY = 3 * 24 * 60 * 60;

const ID_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return [...bytes].map((byte) => ID_CHARACTERS[byte % ID_CHARACTERS.length]).join('');
}

const line = (event: object) => encoder.encode(`${JSON.stringify(event)}\n`);

function deliver(message: ServerMessage): void {
  cache.push(message);
  for (const subscription of subscriptions) {
    if (subscription.topics.includes(message.topic)) subscription.controller.enqueue(line(message));
  }
}

/** Publish a sample message as the server would have received it */
export function publishSample({
  minutesAgo = 0,
  read: _read,
  ...fields
}: Partial<SampleMessage> & { topic: string; read?: boolean }): string {
  const time = now() - Math.round(minutesAgo * 60);
  const message: ServerMessage = { id: newId(), time, expires: time + CACHE_DURATION, event: 'message', ...fields };
  deliver(message);
  return message.id;
}

/** The sample inbox; returns the ids of the messages to show as read */
export function seedServer(): string[] {
  return MESSAGES.flatMap((sample) => {
    const id = publishSample(sample);
    return sample.read ? [id] : [];
  });
}

/** A header value as ntfy reads it: RFC 2047 (=?utf-8?B?…?=) decoded */
function header(request: Request, name: string): string | undefined {
  const value = request.headers.get(name);
  if (value === null) return undefined;
  const encoded = /^=\?utf-8\?b\?([^?]*)\?=$/i.exec(value);
  if (!encoded) return value;
  const bytes = Uint8Array.from(atob(encoded[1]!), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** ntfy's JSON error body */
function error(status: number, code: number, text: string): Response {
  return Response.json({ code, http: status, error: text }, { status });
}

const UNITS: Record<string, number> = { s: 1, sec: 1, second: 1, m: 60, min: 60, minute: 60, h: 3600, hour: 3600, d: 86400, day: 86400 };

/** A duration as ntfy reads it ("45m", "2 days", "1h30m"), in seconds; null if it isn't one */
function durationSeconds(value: string): number | null {
  const text = value.trim().toLowerCase();
  const parts = [...text.matchAll(/(\d+)\s*([a-z]+)/g)];
  if (
    parts.length === 0 ||
    parts
      .map(([part]) => part)
      .join('')
      .replaceAll(/\s/g, '') !== text.replaceAll(/\s/g, '')
  )
    return null;
  let seconds = 0;
  for (const [, amount, unit] of parts) {
    const factor = UNITS[unit!.replace(/s$/, '')] ?? UNITS[unit!];
    if (!factor) return null;
    seconds += Number(amount) * factor;
  }
  return seconds;
}

/** The delivery time of an X-Delay value: a unix time, a duration, or "[tomorrow] 9am" in the browser's time zone */
function deliveryTime(value: string): number | null {
  const text = value.trim().toLowerCase();
  if (/^\d{10}$/.test(text)) return Number(text);
  const duration = durationSeconds(text);
  if (duration !== null) return now() + duration;
  if (text === 'tomorrow') return now() + 86400;
  const clock = /^(tomorrow\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(text);
  if (!clock) return null;
  const [, tomorrow, hours, minutes = '0', half] = clock;
  let hour = Number(hours) % (half ? 12 : 24);
  if (half === 'pm') hour += 12;
  const date = new Date();
  date.setHours(hour, Number(minutes), 0, 0);
  if (tomorrow || date.getTime() <= Date.now()) date.setDate(date.getDate() + 1);
  return Math.floor(date.getTime() / 1000);
}

async function publish(request: Request, topic: string): Promise<Response> {
  const filename = header(request, 'X-Filename');
  const priorityHeader = header(request, 'X-Priority');
  const priority = priorityHeader === undefined ? undefined : Number(priorityHeader);
  if (priority !== undefined && !(Number.isInteger(priority) && priority >= 1 && priority <= 5)) {
    return error(400, 40007, 'invalid priority');
  }
  const id = newId();
  let attachment: ServerMessage['attachment'];
  let message: string;
  if (filename) {
    const body = await request.blob();
    const extension = /\.[A-Za-z0-9]{1,8}$/.exec(filename)?.[0] ?? '';
    attachment = {
      name: filename,
      type: header(request, 'Content-Type') || undefined,
      size: body.size,
      expires: now() + 3 * 60 * 60,
      url: `${ORIGIN}/file/${id}${extension}`,
    };
    message = header(request, 'X-Message') || `You received a file: ${filename}`;
  } else {
    message = (await request.text()) || 'triggered';
  }

  const delay = header(request, 'X-Delay');
  let time = now();
  if (delay) {
    const at = deliveryTime(delay);
    if (at === null) return error(400, 40004, 'invalid delay parameter: unable to parse delay');
    if (at < time + MIN_DELAY) return error(400, 40005, 'invalid delay parameter: too small, please refer to the docs');
    if (at > time + MAX_DELAY) return error(400, 40006, 'invalid delay parameter: too large, please refer to the docs');
    time = at;
  }

  const tags = header(request, 'X-Tags')
    ?.split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  const published: ServerMessage = {
    id,
    time,
    expires: time + CACHE_DURATION,
    event: 'message',
    topic,
    title: header(request, 'X-Title'),
    message,
    ...(priority !== undefined && { priority }),
    ...(tags?.length && { tags }),
    click: header(request, 'X-Click'),
    ...(/^(yes|true|1)$/i.test(header(request, 'X-Markdown') ?? '') && { content_type: 'text/markdown' }),
    attachment,
  };
  // A delayed message is held until its time, and only while the page is open
  if (time > now()) setTimeout(() => deliver(published), (time - now()) * 1000);
  else deliver(published);
  return Response.json(published);
}

/** Polls: since is "all", a unix time (inclusive), a duration such as "12h", or a message id */
function poll(topic: string, since: string): Response {
  const messages = cache.filter((message) => message.topic === topic && message.time <= now());
  let selected = messages;
  if (/^\d+$/.test(since)) selected = messages.filter((message) => message.time >= Number(since));
  else if (since !== 'all') {
    const duration = durationSeconds(since);
    if (duration !== null) selected = messages.filter((message) => message.time >= now() - duration);
    else {
      const index = cache.findIndex((message) => message.id === since);
      // An unknown (expired) id replays the whole cache
      if (index >= 0) selected = messages.filter((message) => cache.indexOf(message) > index);
    }
  }
  const body = selected.map((message) => JSON.stringify(message)).join('\n');
  return new Response(body ? `${body}\n` : '', {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', Date: new Date().toUTCString(), 'X-Messages-Truncated': '0' },
  });
}

function subscribe(topics: string[], signal: AbortSignal | null): Response {
  let subscription: Subscription;
  let keepalive: ReturnType<typeof setInterval>;
  const close = () => {
    clearInterval(keepalive);
    subscriptions.delete(subscription);
  };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      subscription = { topics, controller };
      subscriptions.add(subscription);
      controller.enqueue(line({ id: newId(), time: now(), event: 'open', topic: topics.join(',') }));
      keepalive = setInterval(
        () => controller.enqueue(line({ id: newId(), time: now(), event: 'keepalive', topic: topics.join(',') })),
        45_000,
      );
      signal?.addEventListener('abort', () => {
        close();
        controller.error(new DOMException('The subscription was closed', 'AbortError'));
      });
    },
    cancel: close,
  });
  return new Response(body, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
}

function remove(topic: string, sequence: string): Response {
  const deletion: ServerMessage = { id: newId(), time: now(), event: 'message_delete', topic, sequence_id: sequence };
  deliver(deletion);
  return Response.json(deletion);
}

/** Answers take a moment from now on, as over a network */
export function simulateLatency(): void {
  latency = 150;
}

/** fetch for the demo page: the ntfy server above, and no other address */
export async function demoFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin !== ORIGIN) throw new TypeError('Failed to fetch: the demo works offline, with its own ntfy server only');
  if (request.signal.aborted) throw request.signal.reason;
  if (latency > 0) await new Promise((resolve) => setTimeout(resolve, latency));

  const parts = url.pathname.split('/').filter(Boolean);
  const topics = parts[0]?.split(',') ?? [];
  const [, action, extra] = parts;
  if (topics.length === 0 || !topics.every((topic) => /^[-\w]{1,64}$/.test(topic))) return error(404, 40401, 'page not found');
  if (request.method === 'GET' && action === 'auth' && topics.length === 1) return Response.json({ success: true });
  if (request.method === 'GET' && action === 'json' && extra === undefined) {
    if (url.searchParams.has('poll'))
      return topics.length === 1 ? poll(topics[0]!, url.searchParams.get('since') ?? 'all') : error(400, 40001, 'invalid request');
    return subscribe(topics, request.signal);
  }
  if ((request.method === 'POST' || request.method === 'PUT') && action === undefined && topics.length === 1)
    return publish(request, topics[0]!);
  if (request.method === 'DELETE' && action && extra === undefined && topics.length === 1) return remove(topics[0]!, action);
  return error(404, 40401, 'page not found');
}
