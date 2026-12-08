import type {AppInfo, Category, ColorFamily, UsageStat} from '../types';
import {COLOR_WORDS} from './colors';

export function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

/** First letters of each word, camelCase humps included: "YouTube Music" -> "ytm". */
function initials(label: string): string {
  return norm(label.replace(/([a-z])([A-Z])/g, '$1 $2'))
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map(w => w[0])
    .join('');
}

/** Scores how well a word matches an app name (0 = no match). */
export function scoreText(label: string, q: string): number {
  const l = norm(label);
  if (!q) {
    return 0;
  }
  if (l === q) {
    return 100;
  }
  if (l.startsWith(q)) {
    return 90 - Math.min(10, l.length - q.length) * 0.5;
  }
  const words = l.split(/[^a-z0-9]+/);
  if (words.some(w => w.startsWith(q))) {
    return 80;
  }
  if (q.length >= 2 && initials(label).startsWith(q)) {
    return 72;
  }
  if (l.includes(q)) {
    return 62;
  }
  // Fuzzy: letters in order with few gaps ("whtsp" -> WhatsApp).
  if (q.length >= 3) {
    let i = 0;
    let gaps = 0;
    let last = -1;
    for (let j = 0; j < l.length && i < q.length; j++) {
      if (l[j] === q[i]) {
        if (last >= 0 && j - last > 1) {
          gaps++;
        }
        last = j;
        i++;
      }
    }
    if (i === q.length && gaps <= Math.max(2, q.length / 2)) {
      return 45 - gaps * 3;
    }
  }
  return 0;
}

export interface SearchContext {
  categoryMap: Record<string, string[]>;
  categories: Category[];
  renames: Record<string, string>;
  usage: Record<string, UsageStat>;
}

/**
 * Searches apps by name, by colour words ("red") and by category names
 * ("shopping"). Every word must match something: "red shop" finds red
 * shopping apps.
 */
export function searchApps(apps: AppInfo[], query: string, ctx: SearchContext): AppInfo[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) {
    return [];
  }
  const catByWord = (w: string) =>
    ctx.categories.filter(c => {
      const n = norm(c.name);
      return n.startsWith(w) || n.split(/[^a-z0-9]+/).some(p => p.startsWith(w) && w.length >= 3);
    });
  const full = norm(query);
  const results: {app: AppInfo; score: number}[] = [];
  for (const app of apps) {
    const label = ctx.renames[app.key] ?? app.label;
    // Whole query as a name first.
    let score = Math.max(scoreText(label, full), label !== app.label ? scoreText(app.label, full) : 0);
    if (!score && words.length >= 1) {
      let total = 0;
      let ok = true;
      for (const w of words) {
        let s = scoreText(label, w);
        const color = COLOR_WORDS[w] as ColorFamily | undefined;
        if (color && app.colors.includes(color)) {
          s = Math.max(s, app.colors[0] === color ? 58 : 46);
        }
        const cats = catByWord(w);
        if (cats.length && (ctx.categoryMap[app.key] || []).some(id => cats.some(c => c.id === id))) {
          s = Math.max(s, 55);
        }
        if (!s && w.length >= 4 && norm(app.pkg).includes(w)) {
          s = 30;
        }
        if (!s) {
          ok = false;
          break;
        }
        total += s;
      }
      score = ok ? total / words.length : 0;
    }
    if (score > 0) {
      const u = ctx.usage[app.key];
      if (u) {
        score += Math.min(8, Math.log2(1 + u.count));
      }
      results.push({app, score});
    }
  }
  results.sort((a, b) => b.score - a.score);
  return results.map(r => r.app);
}

/** Apps you are likely to open now, from how often and at what hours you use them. */
export function suggestApps(apps: AppInfo[], usage: Record<string, UsageStat>, count: number): AppInfo[] {
  const now = Date.now();
  const hour = new Date().getHours();
  const scored: {app: AppInfo; s: number}[] = [];
  for (const app of apps) {
    const u = usage[app.key];
    if (!u || u.count < 1) {
      continue;
    }
    const near = (u.hours[hour] || 0) * 2 + (u.hours[(hour + 23) % 24] || 0) + (u.hours[(hour + 1) % 24] || 0);
    const hoursAgo = (now - u.last) / 3600000;
    const recency = hoursAgo < 1 ? 3 : hoursAgo < 6 ? 2 : hoursAgo < 24 ? 1 : 0;
    scored.push({app, s: Math.log2(1 + u.count) + near * 0.6 + recency});
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, count).map(x => x.app);
}

export interface SettingsEntry {
  label: string;
  kind: string;
  words: string;
}

export const SYSTEM_SETTINGS: SettingsEntry[] = [
  {label: 'Wi-Fi', kind: 'wifi', words: 'wifi wi-fi wireless internet network'},
  {label: 'Bluetooth', kind: 'bluetooth', words: 'bluetooth bt headphones earbuds'},
  {label: 'Battery', kind: 'battery', words: 'battery power charge'},
  {label: 'Display & brightness', kind: 'display', words: 'display brightness screen dark mode'},
  {label: 'Sound & vibration', kind: 'sound', words: 'sound volume ringtone vibration'},
  {label: 'Apps', kind: 'apps', words: 'apps applications manage'},
  {label: 'Location', kind: 'location', words: 'location gps'},
  {label: 'Storage', kind: 'storage', words: 'storage space memory'},
  {label: 'Mobile network', kind: 'network', words: 'mobile data network sim cellular'},
  {label: 'Airplane mode', kind: 'airplane', words: 'airplane flight mode'},
  {label: 'Security', kind: 'security', words: 'security lock fingerprint password pin'},
  {label: 'Date & time', kind: 'date', words: 'date time clock timezone'},
  {label: 'Language', kind: 'language', words: 'language keyboard locale'},
  {label: 'Accounts', kind: 'accounts', words: 'accounts sync google'},
  {label: 'Privacy', kind: 'privacy', words: 'privacy permissions'},
  {label: 'NFC', kind: 'nfc', words: 'nfc contactless tap pay'},
  {label: 'Developer options', kind: 'developer', words: 'developer usb debugging'},
  {label: 'All settings', kind: 'settings', words: 'settings system phone'},
];

export function searchSettings(query: string): SettingsEntry[] {
  const q = norm(query);
  if (q.length < 3) {
    return [];
  }
  return SYSTEM_SETTINGS.filter(
    e => norm(e.label).includes(q) || e.words.split(' ').some(w => w.startsWith(q)),
  ).slice(0, 3);
}

export interface WebAction {
  label: string;
  url: string;
}

const ENGINES: Record<string, string> = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  bing: 'https://www.bing.com/search?q=',
  brave: 'https://search.brave.com/search?q=',
};

const SHORTCUTS: {prefix: string; name: string; url: string}[] = [
  {prefix: 'yt', name: 'YouTube', url: 'https://www.youtube.com/results?search_query='},
  {prefix: 'maps', name: 'Maps', url: 'https://www.google.com/maps/search/'},
  {prefix: 'm', name: 'Maps', url: 'https://www.google.com/maps/search/'},
  {prefix: 'w', name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Special:Search?search='},
  {prefix: 'play', name: 'Play Store', url: 'https://play.google.com/store/search?c=apps&q='},
  {prefix: 'r', name: 'Reddit', url: 'https://www.reddit.com/search/?q='},
  {prefix: 'img', name: 'Images', url: 'https://www.google.com/search?tbm=isch&q='},
  {prefix: 'tr', name: 'Translate', url: 'https://translate.google.com/?sl=auto&tl=en&text='},
  {prefix: 'g', name: 'Google', url: 'https://www.google.com/search?q='},
  {prefix: 'ddg', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q='},
];

export const SHORTCUT_HELP = SHORTCUTS.filter(s => s.prefix !== 'm').map(s => `${s.prefix} …  ${s.name}`);

export function webActions(query: string, engine: string): WebAction[] {
  const q = query.trim();
  if (!q) {
    return [];
  }
  if (/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(q) && !q.includes(' ')) {
    const url = q.startsWith('http') ? q : `https://${q}`;
    return [{label: `Open ${q}`, url}];
  }
  const space = q.indexOf(' ');
  if (space > 0) {
    const prefix = q.slice(0, space).toLowerCase();
    const rest = q.slice(space + 1).trim();
    const sc = SHORTCUTS.find(s => s.prefix === prefix);
    if (sc && rest) {
      return [{label: `${sc.name}: ${rest}`, url: sc.url + encodeURIComponent(rest)}];
    }
  }
  const base = ENGINES[engine] ?? ENGINES.google;
  const name = engine === 'duckduckgo' ? 'DuckDuckGo' : engine[0].toUpperCase() + engine.slice(1);
  return [
    {label: `Search ${name} for “${q}”`, url: base + encodeURIComponent(q)},
    {label: `Play Store: ${q}`, url: SHORTCUTS.find(s => s.prefix === 'play')!.url + encodeURIComponent(q)},
  ];
}
