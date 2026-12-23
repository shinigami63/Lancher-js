/** Custom widgets: adding and changing them, and what their buttons do. */
import {native} from './native';
import {launch} from './store/actions';
import {customKey, placeOnPanel} from './store/panel';
import {launcher, newId, openOverlay, runtime, toast} from './store/store';
import type {ActionRun, CustomWidget, MediaInfo, WidgetPosition, WidgetShowWhen} from './types';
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

export const ACTION_NAME = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * Runs ~/.lancher/actions/<name>.sh in Termux. Only a plain name crosses over, never a command,
 * and a second tap while it is still running is ignored. Widgets see the run in state.actions.
 */
export async function runAction(name: string): Promise<ActionRun> {
  if (!ACTION_NAME.test(name)) {
    throw new Error('An action name is letters, digits, - and _ only');
  }
  const now = runtime.get().actions[name];
  if (now?.status === 'running') {
    return now;
  }
  const started = Date.now();
  const set = (run: ActionRun) => runtime.set(s => ({actions: {...s.actions, [name]: run}}));
  set({status: 'running', started});
  native.haptic('tap');
  let run: ActionRun;
  try {
    const r = await native.runTermuxAction(name);
    const output = (r.stdout || r.stderr || '').trim().split('\n').slice(-6).join('\n');
    run = r.ok
      ? {status: 'ok', started, finished: Date.now(), code: r.code ?? 0, output}
      : {status: 'failed', started, finished: Date.now(), code: r.code, error: r.error || 'It failed', output};
  } catch (e) {
    run = {status: 'failed', started, finished: Date.now(), error: e instanceof Error ? e.message : String(e)};
  }
  set(run);
  native.haptic(run.status === 'ok' ? 'confirm' : 'long');
  if (run.status === 'failed') {
    toast(`${name}: ${run.error}`);
  }
  return run;
}

/** Links a widget may open. Nothing that reads files or names an Android component. */
const SAFE_URL = /^(?!(file|content|data|javascript|intent|android-app):)[a-z][a-z0-9+.-]*:/i;

/** Handles a message posted by a widget's page. */
export function widgetMessage(widgetId: string, raw: string) {
  let m: {type?: string; action?: string; value?: number; app?: string; url?: string; message?: string; name?: string};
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
      // The launcher's own forecast sheet, for a widget that shows the weather.
      if (String(m.url) === 'lancher://weather') {
        openOverlay({type: 'weather'});
      } else if (SAFE_URL.test(String(m.url))) {
        native.openUrl(String(m.url));
      }
      break;
    case 'hide':
      runtime.set(s => ({dismissedWidgets: [...s.dismissedWidgets.filter(x => x !== widgetId), widgetId]}));
      break;
    case 'haptic':
      native.haptic('tap');
      break;
    case 'run':
      runAction(String(m.name ?? '')).catch(e => addError(widgetId, `run: ${e instanceof Error ? e.message : e}`));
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
