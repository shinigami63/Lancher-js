import {DeviceEventEmitter, EmitterSubscription} from 'react-native';
import Native from '../specs/NativeLancher';
import type {
  AppInfo,
  Contact,
  IconPackInfo,
  MaterialColors,
  Shortcut,
  SystemInfo,
  WidgetProvider,
} from './types';

function parse<T>(json: string, fallback: T): T {
  if (!json) {
    return fallback;
  }
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

/** Typed wrapper around the native module. */
export const native = {
  loadState: (): string => Native.loadState(),
  saveState: (json: string) => Native.saveState(json),

  getApps: async (opts: {shape: string; iconPack: string}): Promise<AppInfo[]> =>
    parse<AppInfo[]>(await Native.getApps(JSON.stringify(opts)), []),
  launchApp: (key: string) => Native.launchApp(key),
  openAppInfo: (key: string) => Native.openAppInfo(key),
  uninstallApp: (pkg: string) => Native.uninstallApp(pkg),
  getShortcuts: async (key: string): Promise<Shortcut[]> =>
    parse<Shortcut[]>(await Native.getShortcuts(key), []),
  launchShortcut: (pkg: string, id: string) => Native.launchShortcut(pkg, id),
  getIconPacks: async (): Promise<IconPackInfo[]> =>
    parse<IconPackInfo[]>(await Native.getIconPacks(), []),
  processCustomIcon: (source: string, shape: string) => Native.processCustomIcon(source, shape),
  pickImage: () => Native.pickImage(),

  getMaterialColors: (): MaterialColors => parse<MaterialColors>(Native.getMaterialColors(), {}),
  getSystemInfo: (): SystemInfo => parse<SystemInfo>(Native.getSystemInfo(), {}),
  setWallpaperBlur: (radius: number) => Native.setWallpaperBlur(radius),
  setWallpaperFromSource: (source: string, target = 'home') =>
    Native.setWallpaperFromSource(source, target),
  setWallpaperGradient: (colors: string[], angle = 135, target = 'home') =>
    Native.setWallpaperGradient(JSON.stringify(colors), angle, target),
  openSystem: (kind: string) => Native.openSystem(kind),
  isDefaultLauncher: () => Native.isDefaultLauncher(),
  haptic: (kind: 'tap' | 'long' | 'tick' | 'confirm' = 'tap') => Native.haptic(kind),
  openUrl: (url: string) => Native.openUrl(url),

  performAction: (action: string) => Native.performAction(action),
  isAccessibilityEnabled: () => Native.isAccessibilityEnabled(),
  isNotificationAccessEnabled: () => Native.isNotificationAccessEnabled(),
  authenticate: (title: string) => Native.authenticate(title),

  searchContacts: async (q: string): Promise<Contact[]> =>
    parse<Contact[]>(await Native.searchContacts(q), []),

  getBadges: (): Record<string, number> => parse<Record<string, number>>(Native.getBadges(), {}),

  getWidgetProviders: async (): Promise<WidgetProvider[]> =>
    parse<WidgetProvider[]>(await Native.getWidgetProviders(), []),
  addWidget: (provider: string) => Native.addWidget(provider),
  removeWidget: (id: number) => Native.removeWidget(id),

  exportBackup: (name: string, json: string) => Native.exportBackup(name, json),
  importBackup: () => Native.importBackup(),

  setBridgeConfig: (enabled: boolean, token: string) => Native.setBridgeConfig(enabled, token),
  bridgeRespond: (id: string, json: string) => Native.bridgeRespond(id, json),
};

export type NativeEvent =
  | 'appsChanged'
  | 'badges'
  | 'homePressed'
  | 'launcherVisible'
  | 'wallpaperChanged'
  | 'systemChanged'
  | 'bridgeCommand';

export function onNative<T = Record<string, unknown>>(
  event: NativeEvent,
  cb: (data: T) => void,
): EmitterSubscription {
  return DeviceEventEmitter.addListener(event, (raw: unknown) => {
    cb(typeof raw === 'string' ? parse<T>(raw, {} as T) : (raw as T));
  });
}
