import type {AppInfo, Category, LauncherState} from '../types';

export function tokensOf(app: AppInfo): string[] {
  const words = app.label
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const pkg = app.pkg.toLowerCase().split(/[._]+/).filter(Boolean);
  return [...words, ...pkg, words.join('')];
}

function keywordMatches(tokens: string[], kw: string): boolean {
  const k = kw.toLowerCase().trim();
  if (!k) {
    return false;
  }
  if (k.length <= 3) {
    return tokens.includes(k);
  }
  return tokens.some(t => t.startsWith(k));
}

/** Categories Lancher would pick for an app on its own. */
export function autoCategories(app: AppInfo, categories: Category[]): string[] {
  const tokens = tokensOf(app);
  const out: string[] = [];
  for (const cat of categories) {
    if (app.sysCategory && cat.sys.includes(app.sysCategory)) {
      out.push(cat.id);
      continue;
    }
    if (cat.keywords.some(k => keywordMatches(tokens, k))) {
      out.push(cat.id);
    }
  }
  // An app in a specific category does not also need "Tools".
  if (out.length > 1 && out.includes('tools')) {
    return out.filter(id => id !== 'tools');
  }
  return out;
}

/** Final category ids per app: manual choices win over automatic ones. */
export function buildCategoryMap(
  apps: AppInfo[],
  state: Pick<LauncherState, 'categories' | 'appCategories'>,
  smart: boolean,
): Record<string, string[]> {
  const valid = new Set(state.categories.map(c => c.id));
  const map: Record<string, string[]> = {};
  for (const app of apps) {
    const manual = state.appCategories[app.key];
    if (manual) {
      map[app.key] = manual.filter(id => valid.has(id));
    } else {
      map[app.key] = smart ? autoCategories(app, state.categories) : [];
    }
  }
  return map;
}
