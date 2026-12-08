/** Custom widgets: adding and changing them, and what their buttons do. */
import {native} from './native';
import {launch} from './store/actions';
import {customKey, placeOnPanel} from './store/panel';
import {launcher, newId, runtime, toast} from './store/store';
import type {CustomWidget, MediaInfo, WidgetPosition, WidgetShowWhen} from './types';
import {norm} from './utils/search';
import {newAppsWidget} from './widgetTemplates/newApps';
import {nowPlayingWidget} from './widgetTemplates/nowPlaying';

export const MAX_WIDGETS = 12;
export const MAX_HTML = 200_000;
export const SHOW_WHEN: WidgetShowWhen[] = ['always', 'media', 'playing', 'charging'];
export const POSITIONS: WidgetPosition[] = ['top', 'bottom', 'panel'];

export function addCustomWidget(w: Omit<CustomWidget, 'id'>): CustomWidget {
  const widget = {...w, id: newId('cw')};
  launcher.set(s => ({customWidgets: [...s.customWidgets, widget]}));
  if (widget.position === 'panel') {
    placeOnPanel(customKey(widget.id));
  }
  return widget;
}

export function changeCustomWidget(id: string, patch: Partial<Omit<CustomWidget, 'id'>>) {
  const was = launcher.get().customWidgets.find(w => w.id === id)?.position;
  launcher.set(s => ({customWidgets: s.customWidgets.map(w => (w.id === id ? {...w, ...patch} : w))}));
  if (patch.position === 'panel' && was !== 'panel') {
    placeOnPanel(customKey(id));
  }
  // A changed widget starts fresh: shown again, with no old errors.
  runtime.set(s => {
    const widgetErrors = {...s.widgetErrors};
    delete widgetErrors[id];
    return {widgetErrors, dismissedWidgets: s.dismissedWidgets.filter(x => x !== id)};
  });
}

export function deleteCustomWidget(id: string) {
  launcher.set(s => ({
    customWidgets: s.customWidgets.filter(w => w.id !== id),
    panelOrder: s.panelOrder.filter(k => k !== customKey(id)),
  }));
}

/**
 * Lancher's own widgets as the panel's ＋ lists them: every one the user has, plus the built-in
 * ones that were deleted.
 */
export function ownWidgets(all: CustomWidget[]): {widget: CustomWidget; saved: boolean}[] {
  const missing = [newAppsWidget(), nowPlayingWidget()].filter(b => !all.some(w => norm(w.name) === norm(b.name)));
  return [...all.map(widget => ({widget, saved: true})), ...missing.map(widget => ({widget, saved: false}))].sort(
    (a, b) => a.widget.name.localeCompare(b.widget.name),
  );
}

export function putOnPanel(widget: CustomWidget, saved: boolean) {
  if (saved) {
    changeCustomWidget(widget.id, {position: 'panel', enabled: true});
  } else if (launcher.get().customWidgets.length < MAX_WIDGETS) {
    addCustomWidget({...widget, position: 'panel'});
  } else {
    toast(`You already have ${MAX_WIDGETS} widgets`);
  }
}

function unDismiss(when: WidgetShowWhen[]) {
  const ids = new Set(launcher.get().customWidgets.filter(w => when.includes(w.showWhen)).map(w => w.id));
  runtime.set(s => ({dismissedWidgets: s.dismissedWidgets.filter(id => !ids.has(id))}));
}

export function setMedia(media: MediaInfo | null) {
  const before = runtime.get().media;
  runtime.set({media});
  // A hidden media widget comes back the next time something starts playing.
  if (media?.playing && !before?.playing) {
    unDismiss(['media', 'playing']);
  }
}

function addError(id: string, message: string) {
  runtime.set(s => ({
    widgetErrors: {...s.widgetErrors, [id]: [...(s.widgetErrors[id] ?? []), message].slice(-8)},
  }));
}

function findApp(ref: string) {
  const apps = runtime.get().apps;
  const n = norm(ref);
  return (
    apps.find(a => a.key === ref || a.pkg === ref) ||
    apps.find(a => norm(a.label) === n) ||
    apps.find(a => norm(a.label).startsWith(n))
  );
}

/** Links a widget may open. Nothing that reads files or names an Android component. */
const SAFE_URL = /^(?!(file|content|data|javascript|intent|android-app):)[a-z][a-z0-9+.-]*:/i;

/** Handles a message posted by a widget's page. */
export function widgetMessage(widgetId: string, raw: string) {
  let m: {type?: string; action?: string; value?: number; app?: string; url?: string; message?: string};
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  switch (m?.type) {
    case 'media':
      native.haptic('tap');
      native.mediaControl(String(m.action), Number(m.value) || 0);
      break;
    case 'launch': {
      const app = findApp(String(m.app ?? ''));
      if (app) {
        launch(app.key);
      } else {
        toast(`No app called ${m.app}`);
      }
      break;
    }
    case 'open':
      if (SAFE_URL.test(String(m.url))) {
        native.openUrl(String(m.url));
      }
      break;
    case 'hide':
      runtime.set(s => ({dismissedWidgets: [...s.dismissedWidgets.filter(x => x !== widgetId), widgetId]}));
      break;
    case 'haptic':
      native.haptic('tap');
      break;
    case 'error':
      addError(widgetId, String(m.message ?? 'Unknown error').slice(0, 500));
      break;
  }
}

export function chargingChanged(was: boolean, now: boolean) {
  if (now && !was) {
    unDismiss(['charging']);
  }
}
