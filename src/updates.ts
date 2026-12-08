/**
 * Self-update from the GitHub release. Every push builds a new APK; the "latest" release holds
 * it as Lancher.apk plus version.json, which says what build it is. Lancher compares that with
 * its own build number, downloads the APK, and hands it to Android's installer.
 */
import {AppState} from 'react-native';
import {native, onNative} from './native';
import {launcher, runtime, toast, updateSettings} from './store/store';
import type {RemoteVersion, UpdateState} from './types';

export const REPO = 'shinigami63/Lancher-js';
export const RELEASE_PAGE = `https://github.com/${REPO}/releases/tag/latest`;
export const VERSION_URL = `https://github.com/${REPO}/releases/download/latest/version.json`;

/** How often to look in the background. */
const AUTO_EVERY = 6 * 60 * 60 * 1000;

const BUSY: UpdateState['phase'][] = ['downloading', 'installing', 'confirm'];

function setUpdate(u: UpdateState) {
  runtime.set({update: u});
}

function remoteOf(u: UpdateState): RemoteVersion | undefined {
  return 'remote' in u ? u.remote : undefined;
}

export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e ?? '');
  if (/network request failed|aborted|timeout|unable to resolve host|failed to connect/i.test(msg)) {
    return 'Could not reach GitHub. Check your internet connection.';
  }
  return msg || 'Something went wrong';
}

type RemoteJson = Pick<RemoteVersion, 'versionCode' | 'apk'> & Partial<RemoteVersion>;

function isRemote(x: unknown): x is RemoteJson {
  const r = x as RemoteJson;
  return (
    !!r &&
    typeof r.versionCode === 'number' &&
    typeof r.apk === 'string' &&
    r.apk.startsWith(`https://github.com/${REPO}/`)
  );
}

export async function fetchRemote(): Promise<RemoteVersion> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(VERSION_URL, {
      headers: {'Cache-Control': 'no-cache', Accept: 'application/json'},
      signal: ctrl.signal,
    });
    if (res.status === 404) {
      throw new Error('No build is published on GitHub right now. Try again in a few minutes.');
    }
    if (!res.ok) {
      throw new Error(`GitHub answered with error ${res.status}`);
    }
    const data: unknown = await res.json();
    if (!isRemote(data)) {
      throw new Error('The release information on GitHub is not valid');
    }
    return {
      versionName: '',
      sha: '',
      date: '',
      notes: '',
      size: 0,
      sha256: '',
      ...data,
    };
  } finally {
    clearTimeout(timer);
  }
}

let checking: Promise<UpdateState> | null = null;

/** Asks GitHub for the newest build. `manual` shows progress and errors; automatic checks stay quiet. */
export function checkForUpdate(manual = false): Promise<UpdateState> {
  const cur = runtime.get().update;
  if (BUSY.includes(cur.phase)) {
    return Promise.resolve(cur);
  }
  if (checking) {
    return checking;
  }
  if (manual) {
    setUpdate({phase: 'checking'});
  }
  checking = (async (): Promise<UpdateState> => {
    try {
      const remote = await fetchRemote();
      const mine = runtime.get().build.versionCode;
      const next: UpdateState =
        remote.versionCode > mine ? {phase: 'available', remote} : {phase: 'current', checkedAt: Date.now()};
      setUpdate(next);
      const {notified} = launcher.get().settings.updates;
      updateSettings({updates: {lastCheck: Date.now()}});
      if (next.phase === 'available' && !manual && notified !== remote.versionCode) {
        updateSettings({updates: {notified: remote.versionCode}});
        toast(`Lancher update ready (build ${remote.versionCode}). Open Settings › Updates.`);
      }
      return next;
    } catch (e) {
      if (manual) {
        const next: UpdateState = {phase: 'error', message: errorText(e)};
        setUpdate(next);
        return next;
      }
      return runtime.get().update;
    } finally {
      checking = null;
    }
  })();
  return checking;
}

/** Downloads and installs the newest build, asking for permission first when needed. */
export async function installUpdate(): Promise<void> {
  let state = runtime.get().update;
  if (BUSY.includes(state.phase)) {
    return;
  }
  let remote = remoteOf(state);
  if (!remote || state.phase === 'error') {
    state = await checkForUpdate(true);
    if (state.phase !== 'available') {
      return;
    }
    remote = state.remote;
  }
  if (!native.canInstallUpdates()) {
    // Android asks once per app: "Allow from this source". We carry on when the user comes back.
    setUpdate({phase: 'permission', remote});
    native.openSystem('installSources');
    return;
  }
  setUpdate({phase: 'downloading', remote, done: 0, total: remote.size});
  const sub = onNative<{done: number; total: number}>('updateProgress', p => {
    const cur = runtime.get().update;
    if (cur.phase === 'downloading') {
      setUpdate({...cur, done: p.done, total: p.total > 0 ? p.total : cur.total});
    }
  });
  try {
    const file = await native.downloadUpdate(remote.apk, remote.sha256);
    setUpdate({phase: 'installing', remote});
    await native.installUpdate(file.path);
    // Android's installer answers through the 'updateStatus' event.
  } catch (e) {
    setUpdate({phase: 'error', message: errorText(e), remote});
  } finally {
    sub.remove();
  }
}

/** Shows Android's install screen again if it was closed or did not open. */
export function continueUpdate() {
  if (!native.continueUpdate()) {
    const remote = remoteOf(runtime.get().update);
    setUpdate(remote ? {phase: 'available', remote} : {phase: 'idle'});
    installUpdate();
  }
}

/** Listens to the installer and to returning from the permission screen. Returns a cleanup. */
export function listenForUpdates(): () => void {
  const status = onNative<{state: string; message?: string}>('updateStatus', ev => {
    const remote = remoteOf(runtime.get().update);
    switch (ev.state) {
      case 'confirm':
        if (remote) {
          setUpdate({phase: 'confirm', remote});
        }
        break;
      case 'done':
        setUpdate({phase: 'current', checkedAt: Date.now()});
        toast('Update installed');
        break;
      case 'cancelled':
        setUpdate(remote ? {phase: 'available', remote} : {phase: 'idle'});
        toast('Update cancelled');
        break;
      default:
        setUpdate({phase: 'error', message: ev.message ?? 'The update failed', remote});
    }
  });
  const app = AppState.addEventListener('change', s => {
    if (s !== 'active') {
      return;
    }
    const cur = runtime.get().update;
    if (cur.phase === 'permission' && native.canInstallUpdates()) {
      installUpdate();
    }
  });
  return () => {
    status.remove();
    app.remove();
  };
}

/** At start: say "Updated" once after an update, and look for a newer build. */
export function startupUpdateCheck() {
  const build = runtime.get().build;
  const {lastRunBuild, autoCheck} = launcher.get().settings.updates;
  if (build.versionCode > 0 && build.versionCode !== lastRunBuild) {
    if (lastRunBuild > 0 && build.versionCode > lastRunBuild) {
      toast(`Lancher updated to build ${build.versionCode} ✓`);
    }
    updateSettings({updates: {lastRunBuild: build.versionCode}});
  }
  if (autoCheck) {
    checkForUpdate(false);
  }
}

/** Called every minute; checks when the last check is old enough. */
export function maybeAutoCheck(now = Date.now()) {
  const {autoCheck, lastCheck} = launcher.get().settings.updates;
  if (autoCheck && now - lastCheck > AUTO_EVERY) {
    checkForUpdate(false);
  }
}

export function formatSize(bytes: number): string {
  if (!bytes) {
    return '';
  }
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}
