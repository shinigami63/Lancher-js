export type ColorFamily =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'brown'
  | 'green'
  | 'teal'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'white'
  | 'gray'
  | 'black';

export interface AppInfo {
  key: string;
  pkg: string;
  activity: string;
  label: string;
  icon: string;
  color: string;
  colors: ColorFamily[];
  sysCategory: string | null;
  installed: number;
  updated: number;
  system: boolean;
  work: boolean;
}

export type HomeItem = {type: 'app'; key: string} | {type: 'folder'; id: string};

export interface Folder {
  id: string;
  name: string;
  apps: string[];
  color?: string;
}

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** Words matched against app names / package names to auto-fill this category. */
  keywords: string[];
  /** Android's own app categories (game, social...) that map here. */
  sys: string[];
}

export type CustomIcon =
  | {type: 'image'; uri: string}
  | {type: 'text'; text: string; bg: string; fg: string};

export type GestureActionType =
  | 'none'
  | 'lock'
  | 'notifications'
  | 'quickSettings'
  | 'recents'
  | 'drawer'
  | 'search'
  | 'settings'
  | 'screenshot'
  | 'powerMenu'
  | 'panel'
  | 'app';

export interface GestureAction {
  type: GestureActionType;
  app?: string;
}

export type ThemeMode = 'system' | 'light' | 'dark' | 'amoled';
export type IconShape = 'system' | 'circle' | 'squircle' | 'rounded' | 'square' | 'teardrop';
export type ClockStyle = 'big' | 'stacked' | 'minimal' | 'analog' | 'none';
export type FontChoice = 'system' | 'light' | 'thin' | 'condensed' | 'medium' | 'serif' | 'mono' | 'casual';
export type DrawerSort = 'az' | 'usage' | 'recent';

export interface Settings {
  theme: ThemeMode;
  /** 'wallpaper' = Material You colours from the wallpaper, otherwise a hex colour. */
  accent: string;
  glass: boolean;
  blurWallpaper: boolean;
  font: FontChoice;
  iconShape: IconShape;
  iconPack: string;
  iconSize: number;
  showLabels: boolean;
  homeColumns: number;
  homeRows: number;
  dockCount: number;
  drawerColumns: number;
  clockStyle: ClockStyle;
  clock24h: boolean;
  showSeconds: boolean;
  showGreeting: boolean;
  showBattery: boolean;
  showAlarm: boolean;
  showDate: boolean;
  showCalendar: boolean;
  weather: {
    enabled: boolean;
    city: string;
    lat: number | null;
    lon: number | null;
    unit: 'c' | 'f';
  };
  drawerSort: DrawerSort;
  showSuggestions: boolean;
  smartCategories: boolean;
  hiddenLock: boolean;
  badges: 'off' | 'dot' | 'count';
  /** Show the app's notifications, with reply, in the long-press menu. */
  menuNotifications: boolean;
  gestures: {
    doubleTap: GestureAction;
    swipeDown: GestureAction;
    swipeLeft: GestureAction;
    swipeRight: GestureAction;
  };
  searchContacts: boolean;
  webEngine: 'google' | 'duckduckgo' | 'bing' | 'brave';
  bridge: {enabled: boolean; token: string};
  updates: {
    /** Look for a new build on GitHub at start and every few hours. */
    autoCheck: boolean;
    lastCheck: number;
    /** Build number already announced with a toast, so it is not repeated. */
    notified: number;
    /** Build number that last ran, to say "Updated" once after an update. */
    lastRunBuild: number;
  };
  onboarded: boolean;
}

export interface UsageStat {
  count: number;
  last: number;
  hours: number[];
}

/** Where a phone widget lives: under the clock, or in the swipe-in widget panel. */
export type WidgetPlace = 'home' | 'panel';
/** Width in the widget panel: the whole row, or two side by side. */
export type WidgetWidth = 'full' | 'half';

export interface WidgetEntry {
  id: number;
  provider: string;
  label: string;
  height: number;
  /** Missing means home. */
  place?: WidgetPlace;
  width?: WidgetWidth;
}

/** What is playing on the phone right now (or was paused a few minutes ago). */
export interface MediaInfo {
  pkg: string;
  app: string;
  title: string;
  artist: string;
  /** Cover picture as a data: or https: URL, "" if the player gave none. */
  art: string;
  playing: boolean;
  /** Position in ms as of `updatedAt` (epoch ms). */
  position: number;
  duration: number;
  updatedAt: number;
  speed: number;
  canPrevious: boolean;
  canNext: boolean;
  canSeek: boolean;
}

export type WidgetShowWhen = 'always' | 'media' | 'playing' | 'charging';
export type WidgetPosition = 'top' | 'bottom' | 'panel';

/** A widget written in HTML, made and edited over the Claude bridge. */
/** What Termux reported for one run of a ~/.lancher/actions script. */
export interface ActionResult {
  ok: boolean;
  code?: number;
  stdout?: string;
  stderr?: string;
  error?: string;
}

/** The last run of one action, as widgets see it in state.actions. */
export interface ActionRun {
  status: 'running' | 'ok' | 'failed';
  /** When it started (epoch ms). */
  started: number;
  /** When it finished, once it has. */
  finished?: number;
  code?: number;
  error?: string;
  /** The last lines it printed. */
  output?: string;
}

export interface CustomWidget {
  id: string;
  name: string;
  html: string;
  /** Height in dp. */
  height: number;
  /** Home screen under the clock, home screen above the dock, or in the widget panel. */
  position: WidgetPosition;
  /** Used in the widget panel; on the home screen widgets are full width. */
  width: WidgetWidth;
  showWhen: WidgetShowWhen;
  enabled: boolean;
}

export interface LauncherState {
  version: number;
  settings: Settings;
  /** Home grid, row by row; null = empty cell. */
  home: (HomeItem | null)[];
  dock: (string | null)[];
  folders: Record<string, Folder>;
  categories: Category[];
  /** Manual category choice per app; overrides automatic sorting for that app. */
  appCategories: Record<string, string[]>;
  hidden: string[];
  renames: Record<string, string>;
  customIcons: Record<string, CustomIcon>;
  usage: Record<string, UsageStat>;
  widgets: WidgetEntry[];
  customWidgets: CustomWidget[];
  /** Order of the widget panel: "c:<custom id>" and "w:<phone widget id>". */
  panelOrder: string[];
}

export interface Shortcut {
  id: string;
  pkg: string;
  label: string;
  icon?: string;
}

/** One message in a chat notification. */
export interface NotifMessage {
  sender: string;
  text: string;
  time: number;
  me: boolean;
}

/** A button on a notification. `reply` means it has a text box (Android's inline reply). */
export interface NotifAction {
  index: number;
  title: string;
  reply: boolean;
  choices: string[];
  kind: 'reply' | 'markRead' | 'delete' | 'call' | 'other';
}

/** One notification: for chat apps this is one conversation. */
export interface AppNotification {
  key: string;
  time: number;
  title: string;
  text: string;
  subText: string;
  group: boolean;
  clearable: boolean;
  canOpen: boolean;
  avatar?: string;
  messages: NotifMessage[];
  lines: string[];
  actions: NotifAction[];
}

export interface AppNotifications {
  /** Notification access is granted. */
  access: boolean;
  items: AppNotification[];
}

export interface Contact {
  id: string;
  name: string;
  number: string;
  photo?: string;
}

export interface MaterialColors {
  accent1?: string[];
  accent2?: string[];
  accent3?: string[];
  neutral1?: string[];
  neutral2?: string[];
  primary?: string;
  darkText?: boolean;
}

export interface SystemInfo {
  battery?: number;
  charging?: boolean;
  /** The next alarm set by a clock app. */
  nextAlarm?: number;
  /** The next calendar reminder; the event itself is only known with calendar access. */
  nextReminder?: {at: number; eventId?: number; begin?: number; end?: number};
  calendar?: boolean;
  defaultLauncher?: boolean;
  sdk?: number;
  accessibility?: boolean;
  notificationAccess?: boolean;
  contacts?: boolean;
}

export interface WidgetProvider {
  provider: string;
  pkg: string;
  label: string;
  app: string;
  minWidth: number;
  minHeight: number;
  preview?: string;
}

export interface BuildInfo {
  versionName: string;
  /** Build number: the GitHub Actions run that made this APK (1 for local builds). */
  versionCode: number;
  sha: string;
  installedAt: number;
  updatedAt: number;
}

/** What the GitHub release says about the newest build (version.json). */
export interface RemoteVersion {
  versionCode: number;
  versionName: string;
  sha: string;
  date: string;
  notes: string;
  apk: string;
  size: number;
  sha256: string;
}

export interface IconPackInfo {
  pkg: string;
  label: string;
  icon?: string;
}

export type UpdateState =
  | {phase: 'idle'}
  | {phase: 'checking'}
  | {phase: 'current'; checkedAt: number}
  | {phase: 'available'; remote: RemoteVersion}
  | {phase: 'permission'; remote: RemoteVersion}
  | {phase: 'downloading'; remote: RemoteVersion; done: number; total: number}
  | {phase: 'installing'; remote: RemoteVersion}
  | {phase: 'confirm'; remote: RemoteVersion}
  | {phase: 'error'; message: string; remote?: RemoteVersion};
