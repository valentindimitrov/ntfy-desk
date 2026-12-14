// What the browser itself would show, drawn in the demo page instead: desktop notifications (in a corner of
// the frame, marked as simulated), a note where the extension would open a tab, and the file dialog the
// extension opens in a window of its own. Text from messages is set with textContent only.

import './demo.css';

interface Handlers {
  click: () => void;
  button: (index: number) => void;
}

let stack: HTMLElement | null = null;
const shown = new Map<string, { card: HTMLElement; handlers: Handlers }>();

function container(): HTMLElement {
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'demo-toasts';
    stack.setAttribute('role', 'status');
    document.body.append(stack);
  }
  return stack;
}

function text(tag: string, className: string, value: string): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = value;
  return element;
}

function closeButton(onClose: () => void): HTMLButtonElement {
  const button = text('button', 'demo-toast-close', '×') as HTMLButtonElement;
  button.type = 'button';
  button.setAttribute('aria-label', 'Dismiss');
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClose();
  });
  return button;
}

interface NotificationContent {
  title: string;
  message: string;
  contextMessage?: string;
  requireInteraction?: boolean;
  buttons?: { title: string }[];
}

/**
 * A desktop notification, as a card in the frame's corner. With `handlers` null, only an existing card is
 * updated (notifications.update); returns whether there was one.
 */
export function showNotification(id: string, content: NotificationContent, newHandlers: Handlers | null): boolean {
  const existing = shown.get(id);
  const handlers = newHandlers ?? existing?.handlers;
  if (!handlers) return false;
  const card = document.createElement('div');
  card.className = 'demo-toast demo-notification';
  const label = text('p', 'demo-toast-label', 'Desktop notification (drawn by this demo)');
  // The whole notification is a button, as in the browser: a click opens what the message points to
  const body = document.createElement('button');
  body.type = 'button';
  body.className = 'demo-notification-body';
  body.append(text('span', 'demo-notification-title', content.title), text('span', 'demo-notification-message', content.message));
  if (content.contextMessage) body.append(text('span', 'demo-notification-context', content.contextMessage));
  card.append(
    label,
    body,
    closeButton(() => hideNotification(id)),
  );
  body.addEventListener('click', () => {
    hideNotification(id);
    handlers.click();
  });
  if (content.buttons?.length) {
    const row = document.createElement('div');
    row.className = 'demo-notification-buttons';
    content.buttons.forEach(({ title }, index) => {
      const button = text('button', 'chip', title) as HTMLButtonElement;
      button.type = 'button';
      button.addEventListener('click', () => handlers.button(index));
      row.append(button);
    });
    card.append(row);
  }
  if (existing) existing.card.replaceWith(card);
  else container().prepend(card);
  shown.set(id, { card, handlers });
  if (!content.requireInteraction) setTimeout(() => shown.get(id)?.card === card && hideNotification(id), 10_000);
  return true;
}

export function hideNotification(id: string): boolean {
  const entry = shown.get(id);
  shown.delete(id);
  entry?.card.remove();
  return Boolean(entry);
}

/** A short note about something only the installed extension does */
export function showNotice(message: string): void {
  const card = document.createElement('div');
  card.className = 'demo-toast demo-notice';
  card.append(
    text('p', 'demo-toast-label', 'Demo'),
    text('p', 'demo-notice-text', message),
    closeButton(() => card.remove()),
  );
  container().prepend(card);
  setTimeout(() => card.remove(), 6_000);
}

/** The file dialog: the extension opens it in a small window of its own, the demo in this page */
export function pickFiles(onPicked: (files: File[]) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.hidden = true;
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.remove();
    if (files.length > 0) onPicked(files);
  });
  document.body.append(input);
  input.click();
}
