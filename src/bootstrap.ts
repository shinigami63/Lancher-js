import {useEffect, useMemo} from 'react';
import {AppState, BackHandler} from 'react-native';
import {handleBridgeCommand} from './bridge';
import {native, onNative} from './native';
import {autoFillDock, closeDrawer, goHome} from './store/actions';
import {closePanel} from './store/panel';
import {closeOverlay, launcher, openOverlay, runtime} from './store/store';
import {buildCategoryMap} from './utils/categorize';
import {listenForUpdates, maybeAutoCheck, startupUpdateCheck} from './updates';
import {fetchWeather} from './utils/weather';
import {chargingChanged, setMedia} from './widgets';
import type {MediaInfo} from './types';

let loading: Promise<void> | null = null;
let again = false;

export function reloadApps(): Promise<void> {
  if (loading) {
    again = true;
    return loading;
  }
  const {iconShape, iconPack} = launcher.get().settings;
  loading = native
    .getApps({shape: iconShape, iconPack})
    .then(apps => {
      apps.sort((a, b) => a.label.localeCompare(b.label, undefined, {sensitivity: 'base'}));
      const first = !runtime.get().appsLoaded;
      runtime.set({apps, appsLoaded: true});
      if (first && !launcher.get().settings.onboarded) {
        autoFillDock(apps);
        openOverlay({type: 'welcome'});
      }
      if (!first) {
        cleanupMissing();
      }
    })
    .catch(() => {})
    .finally(() => {
      loading = null;
      if (again) {
        again = false;
        reloadApps();
      }
    });
  return loading;
}

/** Removes uninstalled apps from the home screen, dock and folders. */
function cleanupMissing() {
  const keys = new Set(runtime.get().apps.map(a => a.key));
  const s = launcher.get();
  const home = s.home.map(i => (i?.type === 'app' && !keys.has(i.key) ? null : i));
  const dock = s.dock.map(k => (k && !keys.has(k) ? null : k));
  const folders = {...s.folders};
  for (const f of Object.values(folders)) {
    folders[f.id] = {...f, apps: f.apps.filter(k => keys.has(k))};
  }
  launcher.set({home, dock, folders});
}

export function refreshSystem() {
  const was = !!runtime.get().system.charging;
  const system = native.getSystemInfo();
  runtime.set({system, material: native.getMaterialColors()});
  chargingChanged(was, !!system.charging);
}

let weatherBusy = false;
export async function refreshWeather(force = false) {
  const w = launcher.get().settings.weather;
  // The forecast sheet needs a reading even when the home screen line is off.
  const open = runtime.get().overlays.some(o => o.type === 'weather');
  if ((!w.enabled && !open) || w.lat === null || w.lon === null || weatherBusy) {
    return;
  }
  const cur = runtime.get().weather;
  if (!force && cur && Date.now() - cur.at < 25 * 60 * 1000) {
    return;
  }
  weatherBusy = true;
  try {
    runtime.set({weather: await fetchWeather(w.lat, w.lon, w.unit)});
  } catch {
    // offline: keep the last reading
  } finally {
    weatherBusy = false;
  }
}

export function useBootstrap() {
  const iconShape = launcher.use(s => s.settings.iconShape);
  const iconPack = launcher.use(s => s.settings.iconPack);
  const bridge = launcher.use(s => s.settings.bridge);
  const weather = launcher.use(s => s.settings.weather);

  useEffect(() => {
    reloadApps();
  }, [iconShape, iconPack]);

  useEffect(() => {
    native.setBridgeConfig(bridge.enabled, bridge.token);
  }, [bridge]);

  useEffect(() => {
    refreshWeather(true);
  }, [weather]);

  useEffect(() => {
    refreshSystem();
    runtime.set({badges: native.getBadges()});
    setMedia(native.getMedia());
    let appsTimer: ReturnType<typeof setTimeout> | null = null;
    const subs = [
      onNative('appsChanged', () => {
        if (appsTimer) {
          clearTimeout(appsTimer);
        }
        appsTimer = setTimeout(reloadApps, 1200);
      }),
      onNative<Record<string, number>>('badges', b => runtime.set({badges: b})),
      onNative<{media: MediaInfo | null}>('media', e => setMedia(e.media ?? null)),
      onNative<{wasVisible?: boolean}>('homePressed', e => goHome(e.wasVisible !== false)),
      onNative('launcherVisible', () => {
        refreshSystem();
        setMedia(native.getMedia());
        refreshWeather();
      }),
      onNative('wallpaperChanged', () => {
        runtime.set(s => ({wallpaperEpoch: s.wallpaperEpoch + 1}));
        setTimeout(refreshSystem, 800);
      }),
      onNative('systemChanged', refreshSystem),
      onNative<{id: string; cmd: string}>('bridgeCommand', async e => {
        const result = await handleBridgeCommand(e.cmd);
        native.bridgeRespond(e.id, JSON.stringify(result));
      }),
    ];
    const stopUpdates = listenForUpdates();
    const firstCheck = setTimeout(startupUpdateCheck, 5000);
    const timer = setInterval(() => {
      refreshSystem();
      refreshWeather();
      maybeAutoCheck();
    }, 60000);
    const appState = AppState.addEventListener('change', st => {
      if (st === 'active') {
        refreshSystem();
      }
    });
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      const r = runtime.get();
      if (r.overlays.length) {
        closeOverlay();
      } else if (r.panel?.open) {
        if (r.panelEdit) {
          runtime.set({panelEdit: false});
        } else {
          closePanel();
        }
      } else if (r.drawerOpen) {
        closeDrawer();
      }
      return true;
    });
    return () => {
      subs.forEach(s => s.remove());
      stopUpdates();
      clearTimeout(firstCheck);
      clearInterval(timer);
      appState.remove();
      back.remove();
    };
  }, []);
}

/** Category ids for every app (manual choices first, then smart sorting). */
export function useCategoryMap(): Record<string, string[]> {
  const apps = runtime.use(s => s.apps);
  const categories = launcher.use(s => s.categories);
  const appCategories = launcher.use(s => s.appCategories);
  const smart = launcher.use(s => s.settings.smartCategories);
  return useMemo(
    () => buildCategoryMap(apps, {categories, appCategories}, smart),
    [apps, categories, appCategories, smart],
  );
}

export function currentCategoryMap(): Record<string, string[]> {
  const s = launcher.get();
  return buildCategoryMap(runtime.get().apps, s, s.settings.smartCategories);
}
