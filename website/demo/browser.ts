// The extension APIs for the website's demo: the website build points `wxt/browser` here
// (website/vite.config.ts), so the real popup and background code run in one page. Storage lives in memory
// and is gone when the page closes. What only a browser can do (desktop notifications, tabs, the file
// dialog's window) is shown in the page instead (ui.ts). Only what ntfy Desk calls is here.

import { addPickedFiles } from '@/utils/stored-files';
import { pickFiles, showNotice, showNotification, hideNotification } from './ui';
import { PAGE } from './sample';

type Listener = (...args: never[]) => unknown;

/** An extension event: addListener and friends, and a way for the demo to fire it */
function event<T extends Listener>() {
  const listeners = new Set<T>();
  return {
    addListener: (listener: T) => void listeners.add(listener),
    removeListener: (listener: T) => void listeners.delete(listener),
    hasListener: (listener: T) => listeners.has(listener),
    listeners,
  };
}

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type AreaName = 'local' | 'sync' | 'session';
const storageChanged = event<(changes: Changes, area: AreaName) => void>();

function storageArea(area: AreaName) {
  const values = new Map<string, unknown>();
  const notify = (changes: Changes) => {
    if (Object.keys(changes).length === 0) return;
    // After the caller's await, as in a browser
    queueMicrotask(() => {
      for (const listener of storageChanged.listeners) listener(changes, area);
    });
  };
  return {
    async get(keys?: string | string[] | Record<string, unknown> | null) {
      const defaults = keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
      const names =
        keys === null || keys === undefined
          ? [...values.keys()]
          : typeof keys === 'string'
            ? [keys]
            : Array.isArray(keys)
              ? keys
              : Object.keys(keys);
      const result: Record<string, unknown> = {};
      for (const name of names) {
        if (values.has(name)) result[name] = structuredClone(values.get(name));
        else if (name in defaults) result[name] = defaults[name];
      }
      return result;
    },
    async set(items: Record<string, unknown>) {
      const changes: Changes = {};
      for (const [name, value] of Object.entries(items)) {
        if (value === undefined) continue;
        changes[name] = { oldValue: structuredClone(values.get(name)), newValue: structuredClone(value) };
        values.set(name, structuredClone(value));
      }
      notify(changes);
    },
    async remove(keys: string | string[]) {
      const changes: Changes = {};
      for (const name of typeof keys === 'string' ? [keys] : keys) {
        if (!values.has(name)) continue;
        changes[name] = { oldValue: values.get(name) };
        values.delete(name);
      }
      notify(changes);
    },
    async clear() {
      await this.remove([...values.keys()]);
    },
  };
}

type MessageListener = (message: unknown, sender: { id: string }, sendResponse: (response?: unknown) => void) => unknown;
const runtimeMessage = event<MessageListener>();
const EXTENSION_ID = 'ntfy-desk-demo';
const EXTENSION_ORIGIN = `chrome-extension://${EXTENSION_ID}`;

/** The popup's requests reach the background's listener in the same page, answered as runtime.sendMessage is */
function sendMessage(message: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let answered = false;
    const sendResponse = (response?: unknown) => {
      answered = true;
      resolve(response);
    };
    for (const listener of runtimeMessage.listeners) {
      const result = listener(structuredClone(message), { id: EXTENSION_ID }, sendResponse);
      if (result === true) return;
      if (result instanceof Promise) return void result.then(resolve, reject);
    }
    if (!answered) resolve(undefined);
  });
}

const alarms = new Map<string, { name: string; periodInMinutes?: number; scheduledTime: number; timer: ReturnType<typeof setTimeout> }>();
const alarmFired = event<(alarm: { name: string }) => void>();

/** What a link or button would open in a new tab: said in the page, so the visitor stays in the demo */
function openTab(url: string | undefined): void {
  if (!url) return;
  if (url.startsWith(EXTENSION_ORIGIN)) showNotice('In the extension, this opens ntfy Desk in a browser tab.');
  else if (url.startsWith('chrome://')) showNotice('In the extension, this opens the browser’s shortcut settings.');
  else showNotice(`In the extension, this opens ${url} in a new tab.`);
}

const notificationClicked = event<(id: string) => void>();
const notificationButtonClicked = event<(id: string, index: number) => void>();
type NotificationOptions = {
  title: string;
  message: string;
  contextMessage?: string;
  requireInteraction?: boolean;
  buttons?: { title: string }[];
};

export const browser = {
  storage: {
    local: storageArea('local'),
    sync: storageArea('sync'),
    session: storageArea('session'),
    onChanged: storageChanged,
  },
  runtime: {
    id: EXTENSION_ID,
    getManifest: () => ({ name: 'ntfy Desk', manifest_version: 3, version: import.meta.env.EXTENSION_VERSION }),
    getURL: (path: string) => `${EXTENSION_ORIGIN}/${path.replace(/^\//, '')}`,
    getContexts: async () => [],
    getPlatformInfo: async () => ({ os: 'linux', arch: 'x86-64' }),
    sendMessage,
    onMessage: runtimeMessage,
    onInstalled: event<() => void>(),
    onStartup: event<() => void>(),
  },
  alarms: {
    async create(name: string, { periodInMinutes, delayInMinutes }: { periodInMinutes?: number; delayInMinutes?: number }) {
      clearTimeout(alarms.get(name)?.timer);
      const fire = (after: number) => {
        const timer = setTimeout(() => {
          for (const listener of alarmFired.listeners) listener({ name });
          if (periodInMinutes) fire(periodInMinutes);
          else alarms.delete(name);
        }, after * 60_000);
        alarms.set(name, { name, periodInMinutes, scheduledTime: Date.now() + after * 60_000, timer });
      };
      fire(delayInMinutes ?? periodInMinutes ?? 1);
    },
    async get(name: string) {
      const alarm = alarms.get(name);
      return alarm && { name: alarm.name, periodInMinutes: alarm.periodInMinutes, scheduledTime: alarm.scheduledTime };
    },
    onAlarm: alarmFired,
  },
  notifications: {
    async create(id: string, options: NotificationOptions) {
      showNotification(id, options, {
        click: () => notificationClicked.listeners.forEach((listener) => listener(id)),
        button: (index) => notificationButtonClicked.listeners.forEach((listener) => listener(id, index)),
      });
      return id;
    },
    async update(id: string, options: NotificationOptions) {
      return showNotification(id, options, null);
    },
    async clear(id: string) {
      return hideNotification(id);
    },
    getAll: async () => ({}),
    onClicked: notificationClicked,
    onButtonClicked: notificationButtonClicked,
    onClosed: event<(id: string) => void>(),
  },
  action: {
    setBadgeText: async () => {},
    setBadgeBackgroundColor: async () => {},
    setTitle: async () => {},
    openPopup: async () => {},
  },
  // The demo's settings are its own and approve nothing: every permission counts as granted
  permissions: {
    contains: async () => true,
    request: async () => true,
    onAdded: event<(permissions: { origins?: string[] }) => void>(),
    onRemoved: event<(permissions: { origins?: string[] }) => void>(),
  },
  tabs: {
    query: async () => [{ id: 1, windowId: 1, index: 0, active: true, highlighted: true, pinned: false, incognito: false, ...PAGE }],
    getCurrent: async () => undefined,
    async create({ url }: { url?: string }) {
      openTab(url);
      return { id: 2 };
    },
    async update() {
      return undefined;
    },
  },
  windows: {
    getCurrent: async () => ({ id: 1 }),
    getLastFocused: async () => ({ id: 1 }),
    /** The file picker's window: the page's own file dialog instead, adding the files as that window does */
    async create({ url }: { url?: string }) {
      if (url?.startsWith(`${EXTENSION_ORIGIN}/filepicker.html`)) {
        pickFiles((files) => addPickedFiles(files).catch((error: unknown) => showNotice(`Could not attach: ${String(error)}`)));
      } else openTab(url);
      return { id: 2 };
    },
    update: async () => undefined,
  },
  commands: {
    getAll: async () => [
      { name: 'open-popup', description: 'Open ntfy Desk', shortcut: 'Alt+Shift+N' },
      { name: 'send-page', description: 'Send this page to ntfy', shortcut: '' },
    ],
    onCommand: event<(command: string) => void>(),
  },
  contextMenus: {
    create: () => 1,
    removeAll: async () => {},
    onClicked: event<() => void>(),
  },
  scripting: {
    executeScript: async () => {
      throw new Error('Not in the demo');
    },
  },
};

export type Browser = typeof browser;
