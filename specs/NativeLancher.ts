import type {TurboModule} from 'react-native';
import {TurboModuleRegistry} from 'react-native';

/**
 * Native side of the launcher. Complex values cross the bridge as JSON strings
 * so the spec stays simple and stable; see src/native.ts for the typed wrapper.
 */
export interface Spec extends TurboModule {
  // ---- persistence ----
  loadState(): string;
  saveState(json: string): void;

  // ---- apps ----
  getApps(optionsJson: string): Promise<string>;
  launchApp(key: string): Promise<boolean>;
  openAppInfo(key: string): void;
  uninstallApp(pkg: string): void;
  getShortcuts(key: string): Promise<string>;
  launchShortcut(pkg: string, id: string): Promise<boolean>;
  getIconPacks(): Promise<string>;
  processCustomIcon(source: string, shape: string): Promise<string>;
  pickImage(): Promise<string>;

  // ---- system / look ----
  getMaterialColors(): string;
  getSystemInfo(): string;
  setWallpaperBlur(radius: number): void;
  setWallpaperFromSource(source: string, target: string): Promise<boolean>;
  setWallpaperGradient(colorsJson: string, angle: number, target: string): Promise<boolean>;
  openSystem(kind: string): void;
  openCalendarEvent(eventId: number, begin: number, end: number): void;
  isDefaultLauncher(): boolean;
  haptic(kind: string): void;
  openUrl(url: string): Promise<boolean>;

  // ---- gestures / permissions ----
  performAction(action: string): Promise<boolean>;
  isAccessibilityEnabled(): boolean;
  isNotificationAccessEnabled(): boolean;
  authenticate(title: string): Promise<boolean>;

  // ---- search ----
  searchContacts(query: string): Promise<string>;

  // ---- badges ----
  getBadges(): string;

  // ---- notifications in the long-press menu ----
  getNotifications(pkg: string): Promise<string>;
  /** Presses a notification button; with text, fills in its reply box first. */
  notificationAction(key: string, index: number, text: string | null): Promise<boolean>;
  openNotification(key: string): boolean;
  dismissNotification(key: string): boolean;

  // ---- media (needs notification access) ----
  /** {"media": {...} | null} for what is playing now; changes also arrive as "media" events. */
  getMedia(): string;
  /** playPause, play, pause, next, previous, seek (value in ms) or open. */
  mediaControl(action: string, value: number): boolean;

  // ---- widgets ----
  getWidgetProviders(): Promise<string>;
  addWidget(provider: string): Promise<number>;
  removeWidget(id: number): void;

  // ---- backup ----
  exportBackup(fileName: string, json: string): Promise<string>;
  importBackup(): Promise<string>;

  // ---- updates ----
  getBuildInfo(): string;
  canInstallUpdates(): boolean;
  downloadUpdate(url: string, sha256: string): Promise<string>;
  installUpdate(path: string): Promise<boolean>;
  continueUpdate(): boolean;

  // ---- Claude bridge ----
  setBridgeConfig(enabled: boolean, token: string): void;
  bridgeRespond(requestId: string, json: string): void;
  writeBridgeFiles(): Promise<string>;
  saveAutoBackup(tag: string, json: string): Promise<string>;
  listAutoBackups(): Promise<string>;
  readAutoBackup(name: string): Promise<string>;

  // ---- Termux actions (~/.lancher/actions/<name>.sh) ----
  runTermuxAction(name: string): Promise<string>;
  canRunTermux(): string;
}

export default TurboModuleRegistry.getEnforcing<Spec>('Lancher');
