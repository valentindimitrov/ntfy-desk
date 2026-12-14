// What the demo starts with: an invented server, its topics, their messages and the settings. Hosts are
// reserved example names; nothing is real. The same story as the website's screenshots
// (scripts/website-screenshots.ts), without the image attachment: the demo loads nothing from the server's address.

export const SERVER_URL = 'https://ntfy.example.com';

export const TOPICS = ['home-lab', 'backups', 'deploys', 'front-door', 'reading-list'];

/** The web page the demo's browser tab shows (Send's "Fill in the current tab") */
export const PAGE = { url: 'https://blog.example.org/quiet-notifications', title: 'Quiet notifications for a noisy home lab' };

export interface SampleMessage {
  topic: string;
  minutesAgo: number;
  /** Marked as read before the visitor sees the inbox */
  read?: boolean;
  title?: string;
  message: string;
  priority?: number;
  tags?: string[];
  click?: string;
  content_type?: string;
  actions?: { action: string; label: string; url: string }[];
}

/** The inbox content, oldest first */
export const MESSAGES: SampleMessage[] = [
  {
    topic: 'front-door',
    minutesAgo: 20 * 60,
    read: true,
    title: 'Parcel delivered',
    message: 'Left with the neighbour at number 14.',
    tags: ['package'],
  },
  {
    topic: 'deploys',
    minutesAgo: 16 * 60,
    read: true,
    title: 'blog: deployed 4f2c91a',
    message: 'Build 2 min 12 s, health check passed.',
    tags: ['rocket'],
    click: 'https://ci.example.com/blog/runs/412',
  },
  {
    topic: 'reading-list',
    minutesAgo: 6 * 60,
    read: true,
    title: 'Quiet notifications for a noisy home lab',
    message: 'https://blog.example.org/quiet-notifications',
    priority: 2,
    tags: ['bookmark'],
  },
  {
    topic: 'home-lab',
    minutesAgo: 185,
    read: true,
    title: 'UPS on battery for 40 seconds',
    message: 'Mains power is back. Battery at 97 %.',
    priority: 4,
    tags: ['electric_plug'],
  },
  {
    topic: 'deploys',
    minutesAgo: 47,
    title: 'api: build failed',
    message: 'Step "test" failed: 2 of 318 tests. Details: https://ci.example.com/api/runs/977',
    priority: 5,
    tags: ['rotating_light'],
    actions: [{ action: 'view', label: 'Open the run', url: 'https://ci.example.com/api/runs/977' }],
  },
  {
    topic: 'backups',
    minutesAgo: 31,
    title: 'Nightly backup finished',
    content_type: 'text/markdown',
    message:
      '**3 volumes** backed up in 14 minutes.\n\n- photos: 212 GB\n- documents: 18 GB\n- databases: 6 GB\n\nNext run: *tomorrow 02:00*. [Open the report](https://backup.example.com/reports/latest)',
    tags: ['white_check_mark'],
  },
  {
    topic: 'home-lab',
    minutesAgo: 12,
    title: 'Disk usage above 85 %',
    message: '/srv/data is at 87 % and growing about 3 % a day.',
    priority: 4,
    tags: ['warning'],
  },
  {
    topic: 'front-door',
    minutesAgo: 4,
    title: 'Doorbell',
    message: 'Someone rang at the front door.',
    tags: ['bell'],
  },
];

/** Published while the visitor looks, to show a message arriving and its desktop notification */
export const LIVE_MESSAGE: Omit<SampleMessage, 'minutesAgo'> & { afterSeconds: number } = {
  afterSeconds: 12,
  topic: 'deploys',
  title: 'api: deployed 9b1e07c',
  message: 'The fix for the failed tests is live. Build 3 min 2 s, health check passed.',
  priority: 4,
  tags: ['rocket'],
  click: 'https://ci.example.com/api/runs/978',
};

/** storage.sync as the settings would save it: the server, the topics, rules and send defaults */
export const SYNC_SETTINGS: Record<string, unknown> = {
  apiUrl: SERVER_URL,
  fallbackUrl: '',
  topics: TOPICS.join(','),
  notifyRules: [
    ['backups', 'off'],
    ['deploys', 'high'],
  ],
  topicSendDefaults: [
    { topic: 'home-lab', priority: 4, tags: ['warning'] },
    { topic: 'reading-list', priority: 2, tags: ['bookmark'] },
  ],
  lastTopic: 'home-lab',
};
