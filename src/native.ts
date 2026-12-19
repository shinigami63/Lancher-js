import {DeviceEventEmitter, EmitterSubscription} from 'react-native';
import Native from '../specs/NativeLancher';
import type {
  ActionResult,
  AppInfo,
  AppNotifications,
  BuildInfo,
  Contact,
  IconPackInfo,
  MediaInfo,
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

export type AutoBackup = {name: string; size: number; time: number};

export type BridgeFilesResult = {
  error?: string;
  running?: boolean;
  appFolder?: string;
  termuxInstalled?: boolean;
  termuxAllowed?: boolean;
  termuxFilesRequested?: boolean;
};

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
  openCalendarEvent: (eventId: number, begin: number, end: number) => Native.openCalendarEvent(eventId, begin, end),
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

  getNotifications: async (pkg: string): Promise<AppNotifications> =>
    parse<AppNotifications>(await Native.getNotifications(pkg), {access: false, items: []}),
  notificationAction: (key: string, index: number, text: string | null = null) =>
    Native.notificationAction(key, index, text),
  openNotification: (key: string): boolean => Native.openNotification(key),
  dismissNotification: (key: string): boolean => Native.dismissNotification(key),

  getMedia: (): MediaInfo | null => parse<{media: MediaInfo | null}>(Native.getMedia(), {media: null}).media ?? null,
  mediaControl: (action: string, value = 0): boolean => Native.mediaControl(action, value),

  getWidgetProviders: async (): Promise<WidgetProvider[]> =>
    parse<WidgetProvider[]>(await Native.getWidgetProviders(), []),
  addWidget: (provider: string) => Native.addWidget(provider),
  removeWidget: (id: number) => Native.removeWidget(id),

  exportBackup: (name: string, json: string) => Native.exportBackup(name, json),
  importBackup: () => Native.importBackup(),

  getBuildInfo: (): BuildInfo =>
    parse<BuildInfo>(Native.getBuildInfo(), {versionName: '', versionCode: 0, sha: '', installedAt: 0, updatedAt: 0}),
  canInstallUpdates: () => Native.canInstallUpdates(),
  downloadUpdate: async (url: string, sha256 = ''): Promise<{path: string; versionName: string; versionCode: number}> =>
    parse(await Native.downloadUpdate(url, sha256), {path: '', versionName: '', versionCode: 0}),
  installUpdate: (path: string) => Native.installUpdate(path),
  continueUpdate: () => Native.continueUpdate(),

  setBridgeConfig: (enabled: boolean, token: string) => Native.setBridgeConfig(enabled, token),
  bridgeRespond: (id: string, json: string) => Native.bridgeRespond(id, json),
  writeBridgeFiles: async (): Promise<BridgeFilesResult> => parse<BridgeFilesResult>(await Native.writeBridgeFiles(), {error: 'No answer'}),
  saveAutoBackup: (tag: string, json: string): Promise<string> => Native.saveAutoBackup(tag, json),
  listAutoBackups: async (): Promise<AutoBackup[]> => parse<AutoBackup[]>(await Native.listAutoBackups(), []),
  readAutoBackup: (name: string): Promise<string> => Native.readAutoBackup(name),

  runTermuxAction: async (name: string): Promise<ActionResult> =>
    parse<ActionResult>(await Native.runTermuxAction(name), {ok: false, error: 'No answer'}),
  canRunTermux: (): {installed: boolean; allowed: boolean} =>
    parse(Native.canRunTermux(), {installed: false, allowed: false}),
};

export type NativeEvent =
  | 'appsChanged'
  | 'badges'
  | 'notifications'
  | 'media'
  | 'homePressed'
  | 'launcherVisible'
  | 'wallpaperChanged'
  | 'systemChanged'
  | 'bridgeCommand'
  | 'updateProgress'
  | 'updateStatus';

export function onNative<T = Record<string, unknown>>(
  event: NativeEvent,
  cb: (data: T) => void,
): EmitterSubscription {
  return DeviceEventEmitter.addListener(event, (raw: unknown) => {
    cb(typeof raw === 'string' ? parse<T>(raw, {} as T) : (raw as T));
  });
}
