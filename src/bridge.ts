/**
 * Claude bridge: commands sent from the phone shell (see docs/CLAUDE_BRIDGE.md).
 * Each command is JSON like {"cmd":"create_folder","name":"Shop","apps":["Amazon","SHEIN"]}.
 */
import {currentCategoryMap, refreshSystem, reloadApps} from './bootstrap';
import {native} from './native';
import {
  addToDock,
  addToFolder,
  addToHome,
  assignToCategory,
  createCategory,
  createFolder,
  deleteCategory,
  deleteFolder,
  dropItem,
  goHome,
  launch,
  removeFromDock,
  removeFromFolder,
  removeFromHome,
  removeWidgetEntry,
  renameApp,
  setAppCategories,
  setCustomIcon,
  setHidden,
  setWidgetPlace,
  updateCategory,
  updateFolder,
} from './store/actions';
import {createDefaultState} from './store/defaults';
import {clampHeight, customKey, openPanel, panelItems, phoneKey, placeOnPanel} from './store/panel';
import {deepMerge, launcher, normalizeState, runtime, toast, updateSettings} from './store/store';
import type {AppInfo, Category, CustomWidget, WidgetEntry} from './types';
import {checkForUpdate, installUpdate} from './updates';
import {norm} from './utils/search';
import {widgetShown} from './utils/widgetDoc';
import {
  ACTION_NAME,
  addCustomWidget,
  changeCustomWidget,
  deleteCustomWidget,
  MAX_HTML,
  MAX_WIDGETS,
  POSITIONS,
  runAction,
  SHOW_WHEN,
} from './widgets';

type Args = Record<string, any>;
type Result = {ok: boolean; [k: string]: unknown};

class BridgeError extends Error {}

/** Finds an app by key, package name or (fuzzy) name. */
function resolveApp(ref: unknown): AppInfo {
  if (typeof ref !== 'string' || !ref.trim()) {
    throw new BridgeError('Missing app');
  }
  const apps = runtime.get().apps;
  const renames = launcher.get().renames;
  const r = ref.trim();
  const n = norm(r);
  const found =
    apps.find(a => a.key === r) ||
    apps.find(a => a.pkg === r) ||
    apps.find(a => norm(renames[a.key] ?? '') === n) ||
    apps.find(a => norm(a.label) === n) ||
    apps.find(a => norm(a.label).startsWith(n)) ||
    apps.find(a => norm(a.label).includes(n));
  if (!found) {
    throw new BridgeError(`No app matches "${ref}". Use list_apps to see names.`);
  }
  return found;
}

function resolveApps(refs: unknown): AppInfo[] {
  const list = Array.isArray(refs) ? refs : [refs];
  return list.map(resolveApp);
}

function resolveCategory(ref: unknown): Category {
  const cats = launcher.get().categories;
  const n = norm(String(ref ?? ''));
  const c = cats.find(x => x.id === ref) || cats.find(x => norm(x.name) === n) || cats.find(x => norm(x.name).startsWith(n));
  if (!c) {
    throw new BridgeError(`No category matches "${ref}"`);
  }
  return c;
}

function resolveFolder(ref: unknown): string {
  const folders = Object.values(launcher.get().folders);
  const n = norm(String(ref ?? ''));
  const f = folders.find(x => x.id === ref) || folders.find(x => norm(x.name) === n);
  if (!f) {
    throw new BridgeError(`No folder matches "${ref}"`);
  }
  return f.id;
}

function resolveCustomWidget(ref: unknown): CustomWidget {
  const list = launcher.get().customWidgets;
  const n = norm(String(ref ?? ''));
  const w = list.find(x => x.id === ref) || list.find(x => norm(x.name) === n);
  if (!w) {
    throw new BridgeError(`No custom widget matches "${ref}". Use list_widgets.`);
  }
  return w;
}

function findPhoneWidget(ref: unknown): WidgetEntry | undefined {
  const list = launcher.get().widgets;
  const n = norm(String(ref ?? ''));
  return list.find(x => String(x.id) === String(ref)) || list.find(x => norm(x.label) === n);
}

/** One of `allowed`, or an error naming them. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (!allowed.includes(value as T)) {
    throw new BridgeError(`${what} must be one of: ${allowed.join(', ')}`);
  }
  return value as T;
}

function widgetHeight(value: unknown): number {
  const h = Number(value);
  if (!Number.isFinite(h)) {
    throw new BridgeError('height must be a number (dp)');
  }
  return clampHeight(h);
}

function checkHtml(html: unknown): string {
  if (typeof html !== 'string' || !html.trim()) {
    throw new BridgeError('Give html');
  }
  if (html.length > MAX_HTML) {
    throw new BridgeError(`html is too long (${html.length} characters, the limit is ${MAX_HTML})`);
  }
  return html;
}

/** The settings of a custom widget that are named in a command. */
function widgetPatch(a: Args): Partial<Omit<CustomWidget, 'id' | 'name' | 'html'>> {
  const patch: Partial<CustomWidget> = {};
  if (a.height !== undefined) {
    patch.height = widgetHeight(a.height);
  }
  if (a.position !== undefined) {
    patch.position = oneOf(a.position, POSITIONS, 'position');
  }
  if (a.width !== undefined) {
    patch.width = oneOf(a.width, ['full', 'half'] as const, 'width');
  }
  if (a.showWhen !== undefined) {
    patch.showWhen = oneOf(a.showWhen, SHOW_WHEN, 'showWhen');
  }
  if (a.enabled !== undefined) {
    patch.enabled = !!a.enabled;
  }
  return patch;
}

function describeWidget(w: CustomWidget) {
  const r = runtime.get();
  const errors = r.widgetErrors[w.id];
  return {
    id: w.id,
    name: w.name,
    position: w.position,
    width: w.width,
    height: w.height,
    showWhen: w.showWhen,
    enabled: w.enabled,
    showingNow: widgetShown(w, r.media, !!r.system.charging, r.dismissedWidgets),
    htmlLength: w.html.length,
    ...(errors?.length ? {errors} : {}),
  };
}

function describePhoneWidget(w: WidgetEntry) {
  return {id: w.id, label: w.label, height: w.height, place: w.place ?? 'home', width: w.width ?? 'full'};
}

function panelNames() {
  return panelItems(launcher.get()).map(i => (i.custom ? i.custom.name : i.phone.label));
}

function summary() {
  const s = launcher.get();
  const apps = runtime.get().apps;
  const name = (k: string) => s.renames[k] ?? apps.find(a => a.key === k)?.label ?? k;
  const cols = s.settings.homeColumns;
  return {
    settings: {...s.settings, bridge: {enabled: s.settings.bridge.enabled}},
    home: s.home.map((i, idx) =>
      i === null
        ? null
        : {
            index: idx,
            row: Math.floor(idx / cols),
            col: idx % cols,
            ...(i.type === 'app'
              ? {type: 'app', app: name(i.key), key: i.key}
              : {type: 'folder', id: i.id, name: s.folders[i.id]?.name, apps: s.folders[i.id]?.apps.map(name)}),
          },
    ),
    dock: s.dock.map(k => (k ? {app: name(k), key: k} : null)),
    folders: Object.values(s.folders).map(f => ({id: f.id, name: f.name, color: f.color, apps: f.apps.map(name)})),
    categories: s.categories.map(c => ({id: c.id, name: c.name, emoji: c.emoji, color: c.color, keywords: c.keywords})),
    hidden: s.hidden.map(name),
    renames: s.renames,
    widgets: s.widgets.map(describePhoneWidget),
    customWidgets: s.customWidgets.map(describeWidget),
    widgetPanel: panelNames(),
    appCount: apps.length,
    version: runtime.get().build,
  };
}

/**
 * Commands that throw away part of the layout. A copy is saved first (kept on the phone, the last
 * 20), and restore_backup puts it back. If the copy can't be saved, the command doesn't run.
 */
const SAFETY_BACKUP = new Set(['reset_home', 'delete_folder', 'delete_category', 'import_layout', 'set_home', 'set_dock']);

/** The whole layout, as export_layout and the safety backups write it (never with the token). */
function snapshot() {
  const s = launcher.get();
  return {...s, settings: {...s.settings, bridge: {enabled: true, token: ''}}, usage: {}};
}

/** Replaces the layout with a saved one, keeping this phone's bridge settings and usage counts. */
function applyLayout(state: unknown) {
  if (!state || typeof state !== 'object') {
    throw new BridgeError('Give state (from export_layout)');
  }
  const cur = launcher.get();
  const next = normalizeState(deepMerge(createDefaultState(), state as Record<string, unknown>));
  next.settings.bridge = cur.settings.bridge;
  next.usage = cur.usage;
  launcher.replace(next);
  reloadApps();
}

/**
 * Read-only view of the usage history Lancher keeps for the drawer's "most used" sort and the
 * "Suggested for now" row: how often each app was opened from Lancher, and at which hours.
 */
function usageReport(a: Args): Record<string, unknown> {
  const s = launcher.get();
  const apps = runtime.get().apps;
  const nameOf = (key: string) => s.renames[key] ?? apps.find(x => x.key === key)?.label ?? key.split('/')[0];
  let keys = Object.keys(s.usage).filter(k => (s.usage[k]?.count ?? 0) > 0);
  if (a.app !== undefined) {
    const key = resolveApp(a.app).key;
    keys = keys.filter(k => k === key);
  }
  const rows = keys
    .map(key => {
      const u = s.usage[key];
      const hours = Array.from({length: 24}, (_, h) => Number(u.hours?.[h]) || 0);
      return {
        name: nameOf(key),
        pkg: apps.find(x => x.key === key)?.pkg ?? key.split('/')[0],
        key,
        count: u.count,
        last: u.last ? new Date(u.last).toISOString() : null,
        hours,
      };
    })
    .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
  const top = Math.max(1, Math.min(20, Number(a.top) || 5));
  const byHour = Array.from({length: 24}, (_, hour) => {
    const opens = rows
      .filter(r => r.hours[hour] > 0)
      .map(r => ({name: r.name, count: r.hours[hour]}))
      .sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
    return {hour, total: opens.reduce((n, o) => n + o.count, 0), top: opens.slice(0, top)};
  });
  return {
    apps: rows,
    byHour,
    totals: {opens: rows.reduce((n, r) => n + r.count, 0), apps: rows.length},
    recording: true,
    suggestionsShown: s.settings.showSuggestions,
    note: 'Counts opens started from Lancher (home, dock, drawer, folders, search), whether or not suggestions are shown. Hours are the phone\'s local time.',
  };
}

const HELP = {
  read: ['help', 'get_state', 'list_apps {filter?, category?, color?}', 'get_app {app}', 'list_icon_packs', 'list_widget_providers',
    'get_usage {app?, top?} (opens from Lancher per app and per hour of the day, phone time)'],
  apps: ['launch {app}', 'hide {app|apps}', 'unhide {app|apps}', 'rename_app {app, name|null}',
    'set_icon {app, url|path|text,bg?,fg?}', 'reset_icon {app}'],
  layout: ['pin {app, where:"home"|"dock", index?}', 'unpin {app, where?}', 'move {from:{area,index}, to:{area,index}}',
    'set_home {items:[app|{folder}|null...]} (replaces home grid, row by row)', 'set_dock {apps:[...]}', 'reset_home'],
  folders: ['create_folder {name, apps:[...], index?, color?}', 'rename_folder {folder, name}', 'set_folder_color {folder, color}',
    'add_to_folder {folder, apps}', 'remove_from_folder {folder, app}', 'delete_folder {folder, keep_apps?}'],
  categories: ['create_category {name, emoji?, color?, keywords?}', 'update_category {category, name?, emoji?, color?, keywords?}',
    'delete_category {category}', 'assign_category {apps, category}', 'unassign_category {apps, category}',
    'set_app_categories {app, categories:[...]|null}'],
  look: ['set_settings {patch:{...}} (any settings key, see get_state)', 'set_wallpaper {url|path, target?:"home"|"lock"|"both"}',
    'set_wallpaper_gradient {colors:["#hex",...], angle?, target?}'],
  widgets: ['list_widgets', 'get_widget {widget} (its html and any errors)',
    'create_widget {name, html, height?, position?:"top"|"bottom"|"panel", width?:"full"|"half", showWhen?:"always"|"media"|"playing"|"charging", enabled?}',
    'update_widget {widget, name?, html? | edits?:[{find,replace}], height?, position?, width?, showWhen?, enabled?, index? (place on the panel)}; for an app widget: {widget:id, position:"home"|"panel", height?, width?, index?}',
    'delete_widget {widget} (custom)', 'remove_widget {id} (app widget)', 'open_panel'],
  actions: ['run_action {name, wait?} (runs ~/.lancher/actions/<name>.sh in Termux; wait:true answers with the result if it ends within 8 s)',
    'list_actions (the last run of each, and whether Termux is installed and allowed)',
    'Widgets run them with lancher.run(name); only scripts in that folder can run.'],
  backup: ['export_layout', 'import_layout {state}',
    'list_backups (the automatic safety copies, newest first)',
    'restore_backup {name?} (newest by default; saves the current layout first, so it can be undone too)',
    'A safety copy is saved before reset_home, delete_folder, delete_category, import_layout, set_home and set_dock; the answer names it in "backup".'],
  updates: ['check_update', 'install_update (Android may ask the user to confirm on screen)'],
  notes: 'App refs accept a name ("WhatsApp"), package (com.whatsapp) or key. Home index = row * columns + col.',
};

export async function handleBridgeCommand(raw: string): Promise<Result> {
  let a: Args;
  try {
    const parsed = JSON.parse(raw);
    a = typeof parsed === 'string' ? {cmd: parsed} : parsed;
  } catch {
    a = {cmd: raw.trim()};
  }
  try {
    const name = String(a.cmd ?? 'help');
    let backup: string | undefined;
    if (SAFETY_BACKUP.has(name)) {
      try {
        backup = await native.saveAutoBackup(name, JSON.stringify(snapshot()));
      } catch {
        return {ok: false, error: 'Could not save a safety backup first, so nothing was changed.'};
      }
    }
    const out = await run(name, a);
    if (a.cmd && !['help', 'ping', 'get_state', 'list_apps', 'get_app', 'get_usage', 'export_layout', 'list_icon_packs', 'list_widget_providers', 'list_widgets', 'get_widget', 'check_update', 'list_actions', 'list_backups'].includes(a.cmd)) {
      toast(`Claude: ${String(a.cmd).replace(/_/g, ' ')}`);
    }
    return {ok: true, ...out, ...(backup ? {backup} : {})};
  } catch (e) {
    return {ok: false, error: e instanceof Error ? e.message : String(e)};
  }
}

async function run(cmd: string, a: Args): Promise<Record<string, unknown>> {
  switch (cmd) {
    case 'help':
      return {commands: HELP};
    case 'ping':
      return {pong: true};
    case 'get_state':
      return summary();
    case 'list_apps': {
      const catMap = currentCategoryMap();
      const s = launcher.get();
      const cats = s.categories;
      let apps = runtime.get().apps;
      if (a.filter) {
        const f = norm(String(a.filter));
        apps = apps.filter(x => norm(x.label).includes(f) || x.pkg.includes(f));
      }
      if (a.category) {
        const c = resolveCategory(a.category);
        apps = apps.filter(x => catMap[x.key]?.includes(c.id));
      }
      if (a.color) {
        apps = apps.filter(x => x.colors.includes(a.color));
      }
      return {
        apps: apps.map(x => ({
          name: s.renames[x.key] ?? x.label,
          pkg: x.pkg,
          key: x.key,
          colors: x.colors,
          categories: (catMap[x.key] ?? []).map(id => cats.find(c => c.id === id)?.name),
          hidden: s.hidden.includes(x.key) || undefined,
        })),
      };
    }
    case 'get_app': {
      const app = resolveApp(a.app);
      return {app, categories: currentCategoryMap()[app.key]};
    }
    case 'get_usage':
      return usageReport(a);
    case 'launch':
      await launch(resolveApp(a.app).key);
      return {};
    case 'hide':
    case 'unhide':
      for (const app of resolveApps(a.apps ?? a.app)) {
        setHidden(app.key, cmd === 'hide');
      }
      return {};
    case 'rename_app':
      renameApp(resolveApp(a.app).key, a.name ?? null);
      return {};
    case 'set_icon': {
      const app = resolveApp(a.app);
      if (a.text) {
        setCustomIcon(app.key, {type: 'text', text: String(a.text).slice(0, 3), bg: a.bg ?? '#3b82f6', fg: a.fg ?? '#ffffff'});
      } else {
        const src = a.url ?? a.path;
        if (!src) {
          throw new BridgeError('Give url, path or text');
        }
        const uri = await native.processCustomIcon(src, launcher.get().settings.iconShape);
        setCustomIcon(app.key, {type: 'image', uri});
      }
      return {};
    }
    case 'reset_icon':
      setCustomIcon(resolveApp(a.app).key, null);
      return {};
    case 'pin': {
      const app = resolveApp(a.app);
      const ok = a.where === 'dock' ? addToDock(app.key, a.index) : addToHome(app.key, a.index);
      if (!ok) {
        throw new BridgeError('No free space there');
      }
      return {};
    }
    case 'unpin': {
      const app = resolveApp(a.app);
      if (a.where !== 'dock') {
        removeFromHome(app.key);
      }
      if (a.where !== 'home') {
        removeFromDock(app.key);
      }
      return {};
    }
    case 'move':
      dropItem(a.from, a.to);
      return {};
    case 'set_home': {
      const s = launcher.get();
      const size = s.settings.homeColumns * s.settings.homeRows;
      const items: unknown[] = Array.isArray(a.items) ? a.items : [];
      if (items.length > size) {
        throw new BridgeError(`Home has ${size} cells (${s.settings.homeColumns}x${s.settings.homeRows}). Change homeRows/homeColumns with set_settings first.`);
      }
      const home = new Array(size).fill(null).map((_, i) => {
        const it = items[i];
        if (it === null || it === undefined) {
          return null;
        }
        if (typeof it === 'object' && it !== null && 'folder' in it) {
          return {type: 'folder' as const, id: resolveFolder((it as {folder: string}).folder)};
        }
        return {type: 'app' as const, key: resolveApp(it).key};
      });
      launcher.set({home});
      return {};
    }
    case 'set_dock': {
      const s = launcher.get();
      const keys = resolveApps(a.apps ?? []).map(x => x.key);
      const dock = new Array(s.settings.dockCount).fill(null).map((_, i) => keys[i] ?? null);
      launcher.set({dock});
      return {};
    }
    case 'reset_home': {
      const s = launcher.get();
      launcher.set({home: s.home.map(() => null), folders: {}});
      return {};
    }
    case 'create_folder': {
      const keys = resolveApps(a.apps ?? []).map(x => x.key);
      if (keys.length < 2) {
        throw new BridgeError('A folder needs at least 2 apps');
      }
      const id = createFolder(a.name ?? 'Folder', keys, a.index, a.color);
      if (!id) {
        throw new BridgeError('Home screen is full');
      }
      return {id};
    }
    case 'rename_folder':
      updateFolder(resolveFolder(a.folder), {name: String(a.name ?? 'Folder')});
      return {};
    case 'set_folder_color':
      updateFolder(resolveFolder(a.folder), {color: a.color});
      return {};
    case 'add_to_folder':
      addToFolder(resolveFolder(a.folder), resolveApps(a.apps ?? a.app).map(x => x.key));
      return {};
    case 'remove_from_folder':
      removeFromFolder(resolveFolder(a.folder), resolveApp(a.app).key, a.to_home !== false);
      return {};
    case 'delete_folder':
      deleteFolder(resolveFolder(a.folder), a.keep_apps !== false);
      return {};
    case 'create_category':
      return {
        id: createCategory({
          name: String(a.name),
          emoji: a.emoji,
          color: a.color,
          keywords: Array.isArray(a.keywords) ? a.keywords : [],
        }),
      };
    case 'update_category': {
      const c = resolveCategory(a.category);
      const patch: Partial<Category> = {};
      for (const k of ['name', 'emoji', 'color', 'keywords'] as const) {
        if (a[k] !== undefined) {
          (patch as Args)[k] = a[k];
        }
      }
      updateCategory(c.id, patch);
      return {};
    }
    case 'delete_category':
      deleteCategory(resolveCategory(a.category).id);
      return {};
    case 'assign_category':
    case 'unassign_category':
      assignToCategory(
        resolveApps(a.apps ?? a.app).map(x => x.key),
        resolveCategory(a.category).id,
        currentCategoryMap(),
        cmd === 'assign_category',
      );
      return {};
    case 'set_app_categories': {
      const app = resolveApp(a.app);
      setAppCategories(app.key, a.categories === null ? null : (a.categories ?? []).map((c: unknown) => resolveCategory(c).id));
      return {};
    }
    case 'set_settings':
    case 'set_layout': {
      const patch = {...(a.patch ?? a.settings ?? {})};
      delete patch.bridge;
      // Let gestures name an app the same way as other commands ("Camera", a package or a key).
      if (patch.gestures && typeof patch.gestures === 'object') {
        const g: Args = {...patch.gestures};
        for (const k of Object.keys(g)) {
          if (g[k]?.type === 'app' && g[k].app) {
            g[k] = {type: 'app', app: resolveApp(g[k].app).key};
          }
        }
        patch.gestures = g;
      }
      updateSettings(patch);
      return {settings: launcher.get().settings};
    }
    case 'set_wallpaper': {
      const src = a.url ?? a.path;
      if (!src) {
        throw new BridgeError('Give url or path');
      }
      await native.setWallpaperFromSource(src, a.target ?? 'home');
      setTimeout(refreshSystem, 1000);
      return {};
    }
    case 'set_wallpaper_gradient': {
      const colors: string[] = Array.isArray(a.colors) ? a.colors : [];
      if (!colors.length) {
        throw new BridgeError('Give colors: ["#hex", ...]');
      }
      await native.setWallpaperGradient(colors, Number(a.angle ?? 135), a.target ?? 'home');
      setTimeout(refreshSystem, 1000);
      return {};
    }
    case 'list_icon_packs':
      return {packs: await native.getIconPacks()};
    case 'list_widget_providers':
      return {providers: (await native.getWidgetProviders()).map(p => ({provider: p.provider, label: p.label, app: p.app}))};
    case 'remove_widget':
      removeWidgetEntry(Number(a.id));
      return {};
    case 'list_widgets': {
      const s = launcher.get();
      return {custom: s.customWidgets.map(describeWidget), app: s.widgets.map(describePhoneWidget), panel: panelNames()};
    }
    case 'get_widget': {
      const w = resolveCustomWidget(a.widget ?? a.id ?? a.name);
      return {widget: {...describeWidget(w), html: w.html}};
    }
    case 'create_widget': {
      const name = String(a.name ?? '').trim();
      if (!name) {
        throw new BridgeError('Give name');
      }
      const list = launcher.get().customWidgets;
      if (list.some(w => norm(w.name) === norm(name))) {
        throw new BridgeError(`A widget called "${name}" already exists. Use update_widget.`);
      }
      if (list.length >= MAX_WIDGETS) {
        throw new BridgeError(`There are already ${MAX_WIDGETS} custom widgets. Delete one first.`);
      }
      const w = addCustomWidget({
        height: 140,
        position: 'bottom',
        width: 'full',
        showWhen: 'always',
        enabled: true,
        ...widgetPatch(a),
        name,
        html: checkHtml(a.html),
      });
      return {widget: describeWidget(w)};
    }
    case 'update_widget': {
      const ref = a.widget ?? a.id;
      const phone = findPhoneWidget(ref);
      if (phone) {
        if (a.height !== undefined || a.width !== undefined) {
          const height = a.height === undefined ? phone.height : widgetHeight(a.height);
          const width = a.width === undefined ? phone.width : oneOf(a.width, ['full', 'half'] as const, 'width');
          launcher.set(s => ({widgets: s.widgets.map(w => (w.id === phone.id ? {...w, height, width} : w))}));
        }
        if (a.position !== undefined) {
          const p = oneOf(a.position, ['home', 'top', 'bottom', 'panel'] as const, 'position');
          const place = p === 'panel' ? 'panel' : 'home';
          if (place !== (phone.place ?? 'home')) {
            setWidgetPlace(phone.id, place);
          }
        }
        if (a.index !== undefined) {
          placeOnPanel(phoneKey(phone.id), Number(a.index));
        }
        return {widget: describePhoneWidget(launcher.get().widgets.find(w => w.id === phone.id)!)};
      }
      const current = resolveCustomWidget(ref);
      const patch: Partial<CustomWidget> = widgetPatch(a);
      if (a.name !== undefined) {
        const name = String(a.name).trim();
        if (!name || launcher.get().customWidgets.some(w => w.id !== current.id && norm(w.name) === norm(name))) {
          throw new BridgeError('Give a name no other widget has');
        }
        patch.name = name;
      }
      if (a.html !== undefined) {
        patch.html = checkHtml(a.html);
      } else if (a.edits !== undefined) {
        let html = current.html;
        for (const e of Array.isArray(a.edits) ? a.edits : [a.edits]) {
          const find = String(e?.find ?? '');
          const count = find ? html.split(find).length - 1 : 0;
          if (count !== 1) {
            throw new BridgeError(`Edit not applied: "${find.slice(0, 80)}" must appear exactly once (found ${count})`);
          }
          html = html.replace(find, () => String(e.replace ?? ''));
        }
        patch.html = checkHtml(html);
      }
      changeCustomWidget(current.id, patch);
      if (a.index !== undefined) {
        placeOnPanel(customKey(current.id), Number(a.index));
      }
      return {widget: describeWidget(launcher.get().customWidgets.find(w => w.id === current.id)!)};
    }
    case 'delete_widget':
      deleteCustomWidget(resolveCustomWidget(a.widget ?? a.id ?? a.name).id);
      return {};
    case 'run_action': {
      const name = String(a.name ?? a.action ?? '');
      if (!ACTION_NAME.test(name)) {
        throw new BridgeError('Give name: a script in ~/.lancher/actions, without .sh (letters, digits, - and _)');
      }
      const job = runAction(name);
      if (!a.wait) {
        job.catch(() => {});
        return {started: name};
      }
      const run = await Promise.race([job, new Promise<null>(r => setTimeout(() => r(null), 8000))]);
      return run ? {run} : {started: name, note: 'Still running; read list_actions in a moment'};
    }
    case 'list_actions':
      return {termux: native.canRunTermux(), actions: runtime.get().actions};
    case 'open_panel':
      goHome(false);
      openPanel();
      return {panel: panelNames()};
    case 'export_layout':
      return {state: snapshot()};
    case 'import_layout':
      applyLayout(a.state);
      return {};
    case 'list_backups':
      return {backups: await native.listAutoBackups()};
    case 'restore_backup': {
      const list = await native.listAutoBackups();
      const name = a.name ? String(a.name) : list[0]?.name;
      if (!name) {
        throw new BridgeError('There are no safety backups yet.');
      }
      let state: unknown;
      try {
        state = JSON.parse(await native.readAutoBackup(name));
      } catch {
        throw new BridgeError(`No backup called "${name}". Use list_backups.`);
      }
      // Save where things stand now first, so the restore can be undone as well.
      const undo = await native.saveAutoBackup('before-restore', JSON.stringify(snapshot()));
      applyLayout(state);
      return {restored: name, undo};
    }
    case 'go_home':
      goHome();
      return {};
    case 'check_update': {
      const st = await checkForUpdate(true);
      return {
        installed: runtime.get().build,
        status: st.phase,
        ...('remote' in st && st.remote ? {latest: st.remote} : {}),
        ...(st.phase === 'error' ? {message: st.message} : {}),
      };
    }
    case 'install_update': {
      const st = await checkForUpdate(true);
      if (st.phase !== 'available') {
        return {status: st.phase, ...(st.phase === 'error' ? {message: st.message} : {})};
      }
      installUpdate();
      return {status: 'started', latest: st.remote};
    }
    default:
      throw new BridgeError(`Unknown command "${cmd}". Send {"cmd":"help"} for the list.`);
  }
}
