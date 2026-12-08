/** The newest installs, as handed to widget pages (`state.newApps`). */
import type {AppInfo, CustomIcon} from '../types';

export const NEW_APPS_MAX = 24;

export interface NewApp {
  key: string;
  name: string;
  installed: number;
  /** A picture the widget page can load, or "" when the icon is letters. */
  icon: string;
  text?: string;
  bg?: string;
  fg?: string;
}

/** Widget pages cannot read files; the launcher answers these two folders at the page's address. */
function pageIcon(uri: string): string {
  const m = /\/(icons|custom)\/([\w-]+\.png)$/.exec(uri);
  return m ? `https://widget.lancher.local/${m[1]}/${m[2]}` : '';
}

/** Apps the user installed, newest first. Hidden apps never show. */
export function newApps(
  apps: AppInfo[],
  hidden: string[],
  renames: Record<string, string>,
  customIcons: Record<string, CustomIcon>,
): NewApp[] {
  const seen = new Set<string>();
  return apps
    .filter(a => !a.system && a.installed > 0 && !hidden.includes(a.key))
    .sort((a, b) => b.installed - a.installed)
    .filter(a => {
      // An app with two launcher icons is still one install.
      const id = `${a.pkg}|${a.work}`;
      if (seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    })
    .slice(0, NEW_APPS_MAX)
    .map(a => {
      const base = {key: a.key, name: renames[a.key] || a.label, installed: a.installed};
      const custom = customIcons[a.key];
      if (custom?.type === 'text') {
        return {...base, icon: '', text: custom.text, bg: custom.bg, fg: custom.fg};
      }
      return {...base, icon: pageIcon(custom?.type === 'image' ? custom.uri : a.icon)};
    });
}
