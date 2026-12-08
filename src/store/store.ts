import {native} from '../native';
import type {
  AppInfo,
  BuildInfo,
  LauncherState,
  MaterialColors,
  MediaInfo,
  Settings,
  SystemInfo,
  UpdateState,
} from '../types';
import {createStore} from './createStore';
import {createDefaultState, defaultSettings, STATE_VERSION} from './defaults';
import {refreshNowPlaying} from '../widgetTemplates/nowPlaying';

// ------------------------------------------------------------------ helpers

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Deep-merges b into a (objects only; arrays and primitives are replaced). */
export function deepMerge<T>(a: T, b: unknown): T {
  if (!isObj(a) || !isObj(b)) {
    return (b === undefined ? a : (b as T));
  }
  const out: Obj = {...a};
  for (const k of Object.keys(b)) {
    const bv = b[k];
    if (bv === undefined) {
      continue;
    }
    out[k] = isObj(out[k]) && isObj(bv) ? deepMerge(out[k], bv) : bv;
  }
  return out as T;
}

/** Fits the home grid to the current size without losing any item. */
export function fitArray<T>(arr: (T | null)[], size: number): (T | null)[] {
  if (arr.length === size) {
    return arr;
  }
  if (arr.length < size) {
    return [...arr, ...new Array(size - arr.length).fill(null)];
  }
  const items = arr.filter(x => x !== null);
  if (items.length <= size) {
    // Keep positions where possible, then pack the overflow into free cells.
    const out = arr.slice(0, size);
    const overflow = arr.slice(size).filter(x => x !== null) as T[];
    for (let i = 0; i < out.length && overflow.length; i++) {
      if (out[i] === null) {
        out[i] = overflow.shift()!;
      }
    }
    return out;
  }
  // More items than cells: keep them all (extras stay stored, not shown).
  return items;
}

export function normalizeState(raw: unknown): LauncherState {
  const base = createDefaultState();
  if (!isObj(raw)) {
    return base;
  }
  const merged = deepMerge(base, raw) as LauncherState;
  merged.version = STATE_VERSION;
  merged.settings = deepMerge(defaultSettings, merged.settings) as Settings;
  if (!Array.isArray(merged.categories)) {
    merged.categories = base.categories;
  }
  const s = merged.settings;
  merged.home = fitArray(Array.isArray(merged.home) ? merged.home : [], s.homeColumns * s.homeRows);
  merged.dock = fitArray(Array.isArray(merged.dock) ? merged.dock : [], s.dockCount);
  merged.hidden = Array.isArray(merged.hidden) ? merged.hidden : [];
  merged.widgets = Array.isArray(merged.widgets) ? merged.widgets : [];
  merged.customWidgets = Array.isArray(merged.customWidgets)
    ? merged.customWidgets
        .filter(w => w && typeof w.id === 'string' && typeof w.html === 'string')
        .map(w => (w.width ? w : {...w, width: 'full' as const}))
        .map(refreshNowPlaying)
    : [];
  merged.panelOrder = Array.isArray(merged.panelOrder) ? merged.panelOrder.filter(x => typeof x === 'string') : [];
  if (Number(raw.version ?? 1) < 2) {
    addPanelGesture(s);
  }
  return merged;
}

/** Version 2 brought the widget panel: give it a free sideways swipe, without taking one away. */
function addPanelGesture(s: Settings) {
  const g = s.gestures;
  if (g.swipeLeft.type === 'panel' || g.swipeRight.type === 'panel') {
    return;
  }
  if (g.swipeLeft.type === 'none') {
    s.gestures = {...g, swipeLeft: {type: 'panel'}};
  } else if (g.swipeRight.type === 'none') {
    s.gestures = {...g, swipeRight: {type: 'panel'}};
  }
}

function loadInitial(): LauncherState {
  try {
    const raw = native.loadState();
    return normalizeState(raw ? JSON.parse(raw) : null);
  } catch {
    return createDefaultState();
  }
}

// --------------------------------------------------------- persistent state

export const launcher = createStore<LauncherState>(loadInitial());

let saveTimer: ReturnType<typeof setTimeout> | null = null;
launcher.subscribe(() => {
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    native.saveState(JSON.stringify(launcher.get()));
  }, 400);
});

export function updateSettings(patch: unknown) {
  launcher.set(s => {
    const settings = deepMerge(s.settings, patch) as Settings;
    const size = settings.homeColumns * settings.homeRows;
    return {
      settings,
      home: fitArray(s.home, size),
      dock: fitArray(s.dock, settings.dockCount),
    };
  });
}

// ------------------------------------------------------------ runtime state

export type Overlay =
  | {type: 'appMenu'; key: string; area: 'home' | 'dock' | 'drawer' | 'folder' | 'search'; index?: number; folderId?: string}
  | {type: 'folder'; id: string}
  | {type: 'settings'; page?: string}
  | {type: 'categories'}
  | {type: 'categoryEdit'; id: string | null}
  | {type: 'appCategories'; key: string}
  | {type: 'prompt'; title: string; initial?: string; placeholder?: string; onSubmit: (text: string) => void}
  | {type: 'choice'; title: string; options: {label: string; value: string; hint?: string}[]; onPick: (value: string) => void}
  | {type: 'appPicker'; title: string; multi?: boolean; selected?: string[]; onDone: (keys: string[]) => void}
  | {type: 'iconEditor'; key: string}
  | {type: 'widgets'}
  | {type: 'widgetPicker'; target?: 'panel'}
  | {type: 'homeMenu'}
  | {type: 'welcome'};

export interface Runtime {
  apps: AppInfo[];
  appsLoaded: boolean;
  badges: Record<string, number>;
  media: MediaInfo | null;
  /** Custom widgets that hid themselves, until what shows them happens again. */
  dismissedWidgets: string[];
  /** The latest errors each custom widget reported, for fixing it over the bridge. */
  widgetErrors: Record<string, string[]>;
  material: MaterialColors;
  system: SystemInfo;
  overlays: Overlay[];
  drawerOpen: boolean;
  /** The letter the A–Z slider is showing, highlighted in the drawer; null when it is not in use. */
  scrub: string | null;
  /** That letter opened the drawer, so the list starts there instead of scrolling to it. */
  scrubFresh: boolean;
  /** The slider was used: the drawer shows the whole list A to Z until it closes. */
  azView: boolean;
  drawerSearching: boolean;
  /** The widget panel: null until first used, then kept (hidden when closed) so it reopens at once. */
  panel: {side: 'left' | 'right'; open: boolean; shown: boolean} | null;
  panelEdit: boolean;
  searchFocus: number;
  homeEpoch: number;
  toast: {text: string; id: number} | null;
  weather: {temp: number; code: number; isDay: boolean; min?: number; max?: number; at: number} | null;
  showHidden: boolean;
  wallpaperEpoch: number;
  build: BuildInfo;
  update: UpdateState;
}

export const runtime = createStore<Runtime>({
  apps: [],
  appsLoaded: false,
  badges: {},
  media: null,
  dismissedWidgets: [],
  widgetErrors: {},
  material: {},
  system: {},
  overlays: [],
  drawerOpen: false,
  scrub: null,
  scrubFresh: false,
  azView: false,
  drawerSearching: false,
  panel: null,
  panelEdit: false,
  searchFocus: 0,
  homeEpoch: 0,
  toast: null,
  weather: null,
  showHidden: false,
  wallpaperEpoch: 0,
  build: native.getBuildInfo(),
  update: {phase: 'idle'},
});

/** A unique React key per opened overlay, so a new panel never reuses the state of an old one. */
const overlayKeys = new WeakMap<Overlay, number>();
let overlaySeq = 0;
function keyed(o: Overlay): Overlay {
  const copy = {...o};
  overlayKeys.set(copy, ++overlaySeq);
  return copy;
}
export function overlayKey(o: Overlay): number {
  let k = overlayKeys.get(o);
  if (k === undefined) {
    k = ++overlaySeq;
    overlayKeys.set(o, k);
  }
  return k;
}

export function openOverlay(o: Overlay) {
  runtime.set(s => ({overlays: [...s.overlays, keyed(o)]}));
}

export function closeOverlay() {
  runtime.set(s => ({overlays: s.overlays.slice(0, -1)}));
}

export function replaceOverlay(o: Overlay) {
  runtime.set(s => ({overlays: [...s.overlays.slice(0, -1), keyed(o)]}));
}

export function closeAllOverlays() {
  runtime.set({overlays: []});
}

let toastId = 0;
export function toast(text: string) {
  toastId += 1;
  const id = toastId;
  runtime.set({toast: {text, id}});
  setTimeout(() => {
    if (runtime.get().toast?.id === id) {
      runtime.set({toast: null});
    }
  }, 2600);
}

export function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
