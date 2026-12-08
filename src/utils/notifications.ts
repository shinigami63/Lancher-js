import type {AppNotification, NotifAction, NotifMessage} from '../types';

/** "now", "5m", "3h", "Yesterday", "Mon", "12 Mar". */
export function timeAgo(time: number, now = Date.now()): string {
  if (!time) {
    return '';
  }
  const diff = Math.max(0, now - time);
  const min = Math.floor(diff / 60000);
  if (min < 1) {
    return 'now';
  }
  if (min < 60) {
    return `${min}m`;
  }
  const d = new Date(time);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (time >= startOfToday) {
    return `${Math.floor(min / 60)}h`;
  }
  if (time >= startOfToday - 86400000) {
    return 'Yesterday';
  }
  if (time >= startOfToday - 6 * 86400000) {
    return d.toLocaleDateString(undefined, {weekday: 'short'});
  }
  return d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
}

/** What a card shows as the conversation: chat messages, inbox lines, or the plain text. */
export function cardMessages(n: AppNotification, max = 6): NotifMessage[] {
  if (n.messages.length) {
    return n.messages.slice(-max);
  }
  if (n.lines.length) {
    return n.lines.slice(-max).map(text => ({sender: '', text, time: n.time, me: false}));
  }
  return n.text ? [{sender: '', text: n.text, time: n.time, me: false}] : [];
}

export function replyAction(n: AppNotification): NotifAction | undefined {
  return n.actions.find(a => a.reply);
}

/** Buttons other than Reply, most useful first ("Mark as read" before the rest). */
export function otherActions(n: AppNotification, max = 3): NotifAction[] {
  const rank = (a: NotifAction) => (a.kind === 'markRead' ? 0 : a.kind === 'call' ? 1 : a.kind === 'delete' ? 3 : 2);
  return n.actions
    .filter(a => !a.reply)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, max);
}

/** The card with your reply added, shown until the app updates its notification. */
export function withSent(n: AppNotification, text: string, now = Date.now()): AppNotification {
  return {...n, messages: [...cardMessages(n, 20), {sender: 'You', text, time: now, me: true}]};
}

/** Initials for a chat without a picture. */
export function initials(name: string): string {
  // Skip words that are only ASCII punctuation ("-", "(work)" keeps "w"); Array.from keeps emoji whole.
  const words = name
    .split(/\s+/)
    .map(w => w.replace(/^[!-/:-@[-`{-~]+/, ''))
    .filter(Boolean);
  if (!words.length) {
    return '?';
  }
  const first = (w: string) => Array.from(w)[0] ?? '';
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')).toUpperCase();
}

/** Whether the sender's name is worth showing above a message (group chats, or several senders). */
export function showSenders(n: AppNotification): boolean {
  if (n.group) {
    return true;
  }
  const others = new Set(n.messages.filter(m => !m.me && m.sender).map(m => m.sender));
  return others.size > 1;
}
