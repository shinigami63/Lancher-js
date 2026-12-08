import {Animated, Easing, Keyboard} from 'react-native';
import {native} from '../native';
import type {
  AppInfo,
  Category,
  ClockStyle,
  CustomIcon,
  Folder,
  GestureAction,
  HomeItem,
  LauncherState,
  WidgetPlace,
  WidgetWidth,
} from '../types';
import {closePanel, openPanel, phoneKey, placeOnPanel, PanelSide} from './panel';
import {
  closeAllOverlays,
  launcher,
  newId,
  openOverlay,
  runtime,
  toast,
  updateSettings,
} from './store';

// ------------------------------------------------------------------ drawer

/** 0 = home, 1 = app drawer open. Shared by the home screen and the drawer. */
export const drawerProgress = new Animated.Value(0);

export function openDrawer(focusSearch = false) {
  // The movement starts first; everything else can follow it.
  // Leaves quickly and settles gently, so a short swipe is enough to send it on its way.
  Animated.timing(drawerProgress, {
    toValue: 1,
    duration: 340,
    easing: Easing.bezier(0.2, 0.75, 0.2, 1),
    useNativeDriver: true,
  }).start();
  runtime.set(s => ({drawerOpen: true, scrub: null, searchFocus: focusSearch ? s.searchFocus + 1 : s.searchFocus}));
  if (launcher.get().settings.blurWallpaper) {
    native.setWallpaperBlur(70);
  }
}

export function closeDrawer(animated = true) {
  Keyboard.dismiss();
  runtime.set({drawerOpen: false, scrub: null});
  native.setWallpaperBlur(0);
  if (!animated) {
    drawerProgress.setValue(0);
    return;
  }
  Animated.timing(drawerProgress, {
    toValue: 0,
    duration: 340,
    easing: Easing.bezier(0.3, 0.3, 0.2, 1),
    useNativeDriver: true,
  }).start();
}

export function goHome(animated = true) {
  closeAllOverlays();
  runtime.set(s => ({showHidden: false, homeEpoch: s.homeEpoch + 1}));
  if (runtime.get().drawerOpen) {
    closeDrawer(animated);
  }
  if (runtime.get().panel?.open) {
    closePanel(animated);
  }
}

// -------------------------------------------------------------------- apps

export function appByKey(key: string): AppInfo | undefined {
  return runtime.get().apps.find(a => a.key === key);
}

export function labelOf(key: string): string {
  const s = launcher.get();
  return s.renames[key] ?? appByKey(key)?.label ?? key.split('/')[0];
}

export async function launch(key: string) {
  native.haptic('tap');
  const ok = await native.launchApp(key);
  if (!ok) {
    toast('Could not open that app');
    return;
  }
  const hour = new Date().getHours();
  launcher.set(s => {
    const prev = s.usage[key] ?? {count: 0, last: 0, hours: new Array(24).fill(0)};
    const hours = [...prev.hours];
    hours[hour] = (hours[hour] || 0) + 1;
    return {usage: {...s.usage, [key]: {count: prev.count + 1, last: Date.now(), hours}}};
  });
  setTimeout(() => goHome(false), 400);
}

// ------------------------------------------------------------- home & dock

export type Area = 'home' | 'dock';
export interface Slot {
  area: Area;
  index: number;
}

export function isOnHome(key: string, s: LauncherState = launcher.get()) {
  return s.home.some(i => i?.type === 'app' && i.key === key);
}

export function isOnDock(key: string, s: LauncherState = launcher.get()) {
  return s.dock.includes(key);
}

export function folderOf(key: string, s: LauncherState = launcher.get()): Folder | undefined {
  return Object.values(s.folders).find(f => f.apps.includes(key));
}

export function addToHome(key: string, index?: number): boolean {
  const s = launcher.get();
  if (isOnHome(key, s)) {
    return true;
  }
  const home = [...s.home];
  let at = index ?? home.findIndex(x => x === null);
  if (at < 0 || at >= home.length) {
    at = home.findIndex(x => x === null);
  }
  if (at < 0) {
    toast('Home screen is full. Add a row in Settings > Home.');
    return false;
  }
  if (home[at] !== null) {
    const free = home.findIndex(x => x === null);
    if (free < 0) {
      toast('Home screen is full');
      return false;
    }
    at = free;
  }
  home[at] = {type: 'app', key};
  launcher.set({home});
  return true;
}

export function removeFromHome(key: string) {
  launcher.set(s => ({home: s.home.map(i => (i?.type === 'app' && i.key === key ? null : i))}));
}

export function addToDock(key: string, index?: number): boolean {
  const s = launcher.get();
  if (s.dock.includes(key)) {
    return true;
  }
  const dock = [...s.dock];
  let at = index ?? dock.findIndex(x => x === null);
  if (at < 0 || at >= dock.length) {
    at = dock.findIndex(x => x === null);
  }
  if (at < 0) {
    toast('Dock is full');
    return false;
  }
  dock[at] = key;
  launcher.set({dock});
  return true;
}

export function removeFromDock(key: string) {
  launcher.set(s => ({dock: s.dock.map(k => (k === key ? null : k))}));
}

/** Drag & drop between home cells and dock slots. Dropping an app on an app makes a folder. */
export function dropItem(from: Slot, to: Slot) {
  const s = launcher.get();
  if (from.area === to.area && from.index === to.index) {
    return;
  }
  const home = [...s.home];
  const dock = [...s.dock];
  const get = (sl: Slot): HomeItem | null =>
    sl.area === 'home' ? home[sl.index] ?? null : dock[sl.index] ? {type: 'app', key: dock[sl.index]!} : null;
  const put = (sl: Slot, item: HomeItem | null) => {
    if (sl.area === 'home') {
      home[sl.index] = item;
    } else {
      dock[sl.index] = item?.type === 'app' ? item.key : null;
    }
  };
  const moving = get(from);
  const target = get(to);
  if (!moving) {
    return;
  }
  if (to.area === 'dock' && moving.type === 'folder') {
    toast('Folders live on the home screen');
    return;
  }
  if (!target) {
    put(to, moving);
    put(from, null);
  } else if (moving.type === 'app' && target.type === 'app' && to.area === 'home') {
    const id = newId('f');
    const folder: Folder = {id, name: 'Folder', apps: [target.key, moving.key]};
    put(to, {type: 'folder', id});
    put(from, null);
    launcher.set({home, dock, folders: {...s.folders, [id]: folder}});
    native.haptic('confirm');
    openOverlay({type: 'folder', id});
    return;
  } else if (moving.type === 'app' && target.type === 'folder') {
    const f = s.folders[target.id];
    put(from, null);
    launcher.set({
      home,
      dock,
      folders: {...s.folders, [f.id]: {...f, apps: f.apps.includes(moving.key) ? f.apps : [...f.apps, moving.key]}},
    });
    native.haptic('confirm');
    return;
  } else {
    if (from.area === 'dock' && target.type === 'folder') {
      return;
    }
    put(to, moving);
    put(from, target);
  }
  launcher.set({home, dock});
}

// ----------------------------------------------------------------- folders

export function createFolder(name: string, apps: string[], index?: number, color?: string): string | null {
  const s = launcher.get();
  const id = newId('f');
  const home = s.home.map(i => (i?.type === 'app' && apps.includes(i.key) ? null : i));
  let at = index ?? -1;
  if (at < 0 || at >= home.length || home[at] !== null) {
    at = home.findIndex(x => x === null);
  }
  if (at < 0) {
    toast('Home screen is full. Add a row in Settings > Home.');
    return null;
  }
  home[at] = {type: 'folder', id};
  // An app lives in one folder at a time.
  const folders: Record<string, Folder> = {};
  for (const f of Object.values(s.folders)) {
    folders[f.id] = {...f, apps: f.apps.filter(k => !apps.includes(k))};
  }
  folders[id] = {id, name: name || 'Folder', apps: [...new Set(apps)], color};
  launcher.set({home, folders});
  cleanupFolders();
  return id;
}

export function addToFolder(folderId: string, keys: string[]) {
  launcher.set(s => {
    const f = s.folders[folderId];
    if (!f) {
      return {};
    }
    const folders: Record<string, Folder> = {};
    for (const other of Object.values(s.folders)) {
      folders[other.id] = other.id === folderId ? other : {...other, apps: other.apps.filter(k => !keys.includes(k))};
    }
    folders[folderId] = {...f, apps: [...new Set([...f.apps, ...keys])]};
    return {
      folders,
      home: s.home.map(i => (i?.type === 'app' && keys.includes(i.key) ? null : i)),
    };
  });
  cleanupFolders();
}

export function removeFromFolder(folderId: string, key: string, toHome = true) {
  launcher.set(s => {
    const f = s.folders[folderId];
    if (!f) {
      return {};
    }
    return {folders: {...s.folders, [folderId]: {...f, apps: f.apps.filter(k => k !== key)}}};
  });
  if (toHome) {
    addToHome(key);
  }
  cleanupFolders();
}

export function updateFolder(folderId: string, patch: Partial<Folder>) {
  launcher.set(s => {
    const f = s.folders[folderId];
    return f ? {folders: {...s.folders, [folderId]: {...f, ...patch, id: folderId}}} : {};
  });
}

export function deleteFolder(folderId: string, keepApps = true) {
  const s = launcher.get();
  const f = s.folders[folderId];
  if (!f) {
    return;
  }
  const folders = {...s.folders};
  delete folders[folderId];
  const home = s.home.map(i => (i?.type === 'folder' && i.id === folderId ? null : i));
  launcher.set({folders, home});
  if (keepApps) {
    for (const k of f.apps) {
      addToHome(k);
    }
  }
}

/** Folders with one app turn back into that app; empty folders disappear. */
export function cleanupFolders() {
  const s = launcher.get();
  let changed = false;
  const folders = {...s.folders};
  const home = [...s.home];
  for (const f of Object.values(s.folders)) {
    const idx = home.findIndex(i => i?.type === 'folder' && i.id === f.id);
    if (f.apps.length <= 1) {
      delete folders[f.id];
      if (idx >= 0) {
        home[idx] = f.apps.length === 1 && !isOnHome(f.apps[0], s) ? {type: 'app', key: f.apps[0]} : null;
      }
      changed = true;
    } else if (idx < 0) {
      // A folder that is not on the home screen: put it back in a free cell.
      const free = home.findIndex(x => x === null);
      if (free >= 0) {
        home[free] = {type: 'folder', id: f.id};
        changed = true;
      }
    }
  }
  if (changed) {
    launcher.set({folders, home});
  }
}

// -------------------------------------------------------------- categories

export function createCategory(c: Partial<Category> & {name: string}): string {
  const id = c.id && !launcher.get().categories.some(x => x.id === c.id) ? c.id : newId('c');
  const cat: Category = {
    id,
    name: c.name,
    emoji: c.emoji || '📁',
    color: c.color || '#6b8afd',
    keywords: c.keywords ?? [],
    sys: c.sys ?? [],
  };
  launcher.set(s => ({categories: [...s.categories, cat]}));
  return id;
}

export function updateCategory(id: string, patch: Partial<Category>) {
  launcher.set(s => ({categories: s.categories.map(c => (c.id === id ? {...c, ...patch, id} : c))}));
}

export function deleteCategory(id: string) {
  launcher.set(s => {
    const appCategories: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(s.appCategories)) {
      appCategories[k] = v.filter(x => x !== id);
    }
    return {categories: s.categories.filter(c => c.id !== id), appCategories};
  });
}

export function moveCategory(id: string, delta: number) {
  launcher.set(s => {
    const list = [...s.categories];
    const i = list.findIndex(c => c.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) {
      return {};
    }
    [list[i], list[j]] = [list[j], list[i]];
    return {categories: list};
  });
}

/** Sets an app's categories by hand (this overrides automatic sorting for it). */
export function setAppCategories(key: string, ids: string[] | null) {
  launcher.set(s => {
    const appCategories = {...s.appCategories};
    if (ids === null) {
      delete appCategories[key];
    } else {
      appCategories[key] = [...new Set(ids)];
    }
    return {appCategories};
  });
}

export function assignToCategory(keys: string[], catId: string, current: Record<string, string[]>, add = true) {
  launcher.set(s => {
    const appCategories = {...s.appCategories};
    for (const k of keys) {
      const base = appCategories[k] ?? current[k] ?? [];
      appCategories[k] = add ? [...new Set([...base, catId])] : base.filter(x => x !== catId);
    }
    return {appCategories};
  });
}

// ------------------------------------------------- hide / rename / icons

export function setHidden(key: string, hidden: boolean) {
  launcher.set(s => ({
    hidden: hidden ? [...new Set([...s.hidden, key])] : s.hidden.filter(k => k !== key),
  }));
  if (hidden) {
    removeFromHome(key);
    removeFromDock(key);
  }
}

export function renameApp(key: string, name: string | null) {
  launcher.set(s => {
    const renames = {...s.renames};
    if (!name || !name.trim()) {
      delete renames[key];
    } else {
      renames[key] = name.trim();
    }
    return {renames};
  });
}

export function setCustomIcon(key: string, icon: CustomIcon | null) {
  launcher.set(s => {
    const customIcons = {...s.customIcons};
    if (icon) {
      customIcons[key] = icon;
    } else {
      delete customIcons[key];
    }
    return {customIcons};
  });
}

// ---------------------------------------------------------------- widgets

export function addWidgetEntry(
  id: number,
  provider: string,
  label: string,
  height: number,
  place: WidgetPlace = 'home',
  width: WidgetWidth = 'full',
) {
  launcher.set(s => ({widgets: [...s.widgets, {id, provider, label, height, place, width}]}));
  if (place === 'panel') {
    placeOnPanel(phoneKey(id));
  }
}

export function removeWidgetEntry(id: number) {
  native.removeWidget(id);
  launcher.set(s => ({
    widgets: s.widgets.filter(w => w.id !== id),
    panelOrder: s.panelOrder.filter(k => k !== phoneKey(id)),
  }));
}

export function resizeWidget(id: number, delta: number) {
  launcher.set(s => ({
    widgets: s.widgets.map(w => (w.id === id ? {...w, height: Math.max(80, Math.min(520, w.height + delta))} : w)),
  }));
}

/** Moves a phone widget between the home screen and the widget panel. */
export function setWidgetPlace(id: number, place: WidgetPlace) {
  launcher.set(s => ({
    widgets: s.widgets.map(w =>
      w.id === id ? {...w, place, height: place === 'home' ? Math.min(w.height, 520) : w.height} : w,
    ),
  }));
  if (place === 'panel') {
    placeOnPanel(phoneKey(id));
  }
}

/** Reorders the phone widgets on the home screen. */
export function moveWidget(id: number, delta: number) {
  launcher.set(s => {
    const list = [...s.widgets];
    const home = list.filter(w => w.place !== 'panel');
    const k = home.findIndex(w => w.id === id);
    const other = home[k + delta];
    if (k < 0 || !other) {
      return {};
    }
    const i = list.findIndex(w => w.id === id);
    const j = list.indexOf(other);
    [list[i], list[j]] = [list[j], list[i]];
    return {widgets: list};
  });
}

// ---------------------------------------------------------------- gestures

export async function runGesture(action: GestureAction, from?: PanelSide) {
  switch (action.type) {
    case 'none':
      return;
    case 'drawer':
      openDrawer();
      return;
    case 'panel':
      openPanel(from);
      return;
    case 'search':
      openDrawer(true);
      return;
    case 'settings':
      openOverlay({type: 'settings'});
      return;
    case 'app':
      if (action.app) {
        launch(action.app);
      }
      return;
    default: {
      const ok = await native.performAction(action.type);
      if (!ok) {
        toast('Turn on “Lancher gestures” in Accessibility to use this gesture');
        setTimeout(() => native.openSystem('accessibility'), 900);
      }
    }
  }
}

export const GESTURE_LABELS: Record<string, string> = {
  none: 'Do nothing',
  lock: 'Lock screen',
  notifications: 'Open notifications',
  quickSettings: 'Open quick settings',
  recents: 'Recent apps',
  drawer: 'Open app drawer',
  search: 'Search',
  panel: 'Widget panel',
  settings: 'Lancher settings',
  screenshot: 'Take screenshot',
  powerMenu: 'Power menu',
  app: 'Open an app',
};

// ----------------------------------------------------------- first setup

const DOCK_GUESSES: string[][] = [
  ['dialer', 'phone', 'contacts'],
  ['messaging', 'messages', 'mms', 'whatsapp'],
  ['chrome', 'browser', 'firefox', 'brave', 'sbrowser'],
  ['camera'],
  ['gallery', 'photos'],
];

/** Fills an empty dock with sensible apps the first time. */
export function autoFillDock(apps: AppInfo[]) {
  const s = launcher.get();
  if (s.dock.some(Boolean)) {
    return;
  }
  const picked: string[] = [];
  for (const guess of DOCK_GUESSES) {
    const app = apps.find(
      a => !picked.includes(a.key) && guess.some(g => a.pkg.toLowerCase().includes(g) || a.label.toLowerCase().includes(g)),
    );
    if (app) {
      picked.push(app.key);
    }
    if (picked.length >= s.settings.dockCount) {
      break;
    }
  }
  const dock = [...s.dock];
  picked.forEach((k, i) => {
    dock[i] = k;
  });
  launcher.set({dock});
}

/**
 * A photo set from here is cropped and scaled to the screen. At any other size some displays
 * blink on bright details. The phone's own picker stays one tap away.
 */
export function chooseWallpaper() {
  openOverlay({
    type: 'choice',
    title: 'Wallpaper',
    options: [
      {label: 'Choose a photo', value: 'photo', hint: 'Fits your screen'},
      {label: "Phone's wallpaper picker", value: 'phone'},
    ],
    onPick: async pick => {
      if (pick === 'phone') {
        native.openSystem('wallpaperPicker');
        return;
      }
      const uri = await native.pickImage();
      if (!uri) {
        return;
      }
      openOverlay({
        type: 'choice',
        title: 'Set it on',
        options: [
          {label: 'Home and lock screen', value: 'both'},
          {label: 'Home screen', value: 'home'},
          {label: 'Lock screen', value: 'lock'},
        ],
        onPick: async target => {
          toast('Setting wallpaper…');
          try {
            await native.setWallpaperFromSource(uri, target);
          } catch {
            toast('Could not set the wallpaper');
          }
        },
      });
    },
  });
}

export const CLOCK_STYLES: {label: string; value: ClockStyle}[] = [
  {label: 'Big', value: 'big'},
  {label: 'Stacked', value: 'stacked'},
  {label: 'Analog', value: 'analog'},
  {label: 'Small', value: 'minimal'},
  {label: 'None', value: 'none'},
];

export function chooseClockStyle() {
  const current = launcher.get().settings.clockStyle;
  openOverlay({
    type: 'choice',
    title: 'Clock style',
    options: CLOCK_STYLES.map(c => ({label: c.label, value: c.value, hint: c.value === current ? '✓' : undefined})),
    onPick: value => {
      updateSettings({clockStyle: value as ClockStyle});
      if (value === 'none') {
        // With no clock left to hold, say where it went.
        toast('To bring it back: Settings › Home screen');
      }
    },
  });
}
