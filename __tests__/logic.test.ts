/**
 * Logic tests that run without a phone: maths, search, smart categories, and
 * the Claude bridge acting on the launcher store (with the native module mocked).
 */
import type {AppInfo} from '../src/types';

const app = (label: string, pkg: string, extra: Partial<AppInfo> = {}): AppInfo => ({
  key: `${pkg}/${pkg}.Main`,
  pkg,
  activity: `${pkg}.Main`,
  label,
  icon: '',
  color: '#000000',
  colors: [],
  sysCategory: null,
  installed: 0,
  updated: 0,
  system: false,
  work: false,
  ...extra,
});

const mockApps: AppInfo[] = [
  app('Amazon Shopping', 'com.amazon.mShop.android.shopping', {colors: ['blue', 'orange']}),
  app('SHEIN', 'com.zzkko', {colors: ['black']}),
  app('Temu', 'com.einnovation.temu', {colors: ['orange']}),
  app('WhatsApp', 'com.whatsapp', {colors: ['green'], sysCategory: 'social'}),
  app('YouTube', 'com.google.android.youtube', {colors: ['red', 'white'], sysCategory: 'video'}),
  app('Camera', 'com.android.camera'),
  app('Calculator', 'com.android.calculator2'),
  app('Netflix', 'com.netflix.mediaclient', {colors: ['red', 'black']}),
];

const mockBackups: {name: string; json: string}[] = [];

jest.mock('../specs/NativeLancher', () => {
  const stub: Record<string, unknown> = {
    saveAutoBackup: (tag: string, json: string) => {
      const name = `auto-${String(mockBackups.length + 1).padStart(3, '0')}-${tag}.json`;
      mockBackups.push({name, json});
      return Promise.resolve(name);
    },
    listAutoBackups: () =>
      Promise.resolve(JSON.stringify([...mockBackups].reverse().map(b => ({name: b.name, size: b.json.length, time: 0})))),
    readAutoBackup: (name: string) => {
      const b = mockBackups.find(x => x.name === name);
      return b ? Promise.resolve(b.json) : Promise.reject(new Error('No backup'));
    },
    loadState: () => '',
    getApps: () => Promise.resolve(JSON.stringify(mockApps)),
    launchApp: () => Promise.resolve(true),
    getSystemInfo: () => '{}',
    getMaterialColors: () => '{}',
  };
  return {
    __esModule: true,
    default: new Proxy(stub, {
      get: (target, key: string) => (key in target ? target[key] : () => Promise.resolve('')),
    }),
  };
});

import {handleBridgeCommand} from '../src/bridge';
import {reloadApps} from '../src/bootstrap';
import {chooseClockStyle, chooseWallpaper} from '../src/store/actions';
import {createDefaultState} from '../src/store/defaults';
import {launcher, runtime, updateSettings} from '../src/store/store';
import {autoCategories, buildCategoryMap} from '../src/utils/categorize';
import {calculate} from '../src/utils/calc';
import {searchApps, webActions} from '../src/utils/search';

describe('calculator', () => {
  it.each([
    ['2+2', '4'],
    ['2 + 3 * 4', '14'],
    ['(2+3)*4', '20'],
    ['2^10', '1,024'],
    ['15% of 200', '30'],
    ['100 + 10%', '110'],
    ['sqrt(16)', '4'],
    ['10/4', '2.5'],
    ['=7*6', '42'],
  ])('%s = %s', (q, want) => {
    expect(calculate(q)).toBe(want);
  });

  it('ignores things that are not maths', () => {
    expect(calculate('whatsapp')).toBeNull();
    expect(calculate('2024')).toBeNull();
    expect(calculate('1/0')).toBeNull();
    expect(calculate('2 +')).toBeNull();
  });
});

describe('smart categories', () => {
  const {categories} = createDefaultState();

  it('sorts shopping apps by name and package', () => {
    expect(autoCategories(mockApps[0], categories)).toContain('shopping');
    expect(autoCategories(mockApps[2], categories)).toContain('shopping');
  });

  it('uses the Android category', () => {
    expect(autoCategories(mockApps[3], categories)).toContain('social');
  });

  it('lets a manual choice win', () => {
    const map = buildCategoryMap(mockApps, {categories, appCategories: {[mockApps[3].key]: ['work']}}, true);
    expect(map[mockApps[3].key]).toEqual(['work']);
  });
});

describe('search', () => {
  const {categories} = createDefaultState();
  const ctx = {
    categories,
    categoryMap: buildCategoryMap(mockApps, {categories, appCategories: {}}, true),
    renames: {},
    usage: {},
  };
  const names = (q: string) => searchApps(mockApps, q, ctx).map(a => a.label);

  it('finds by name, prefix and initials', () => {
    expect(names('whats')[0]).toBe('WhatsApp');
    expect(names('yt')).toContain('YouTube');
  });

  it('finds by icon colour', () => {
    const red = names('red');
    expect(red).toEqual(expect.arrayContaining(['YouTube', 'Netflix']));
    expect(red).not.toContain('WhatsApp');
  });

  it('finds by category, and by colour plus category', () => {
    expect(names('shopping')).toEqual(expect.arrayContaining(['Amazon Shopping', 'SHEIN', 'Temu']));
    expect(names('orange shop')).toEqual(expect.arrayContaining(['Amazon Shopping', 'Temu']));
    expect(names('orange shop')).not.toContain('SHEIN');
  });

  it('offers web shortcuts', () => {
    const acts = webActions('yt lofi', 'google');
    expect(acts[0].url).toContain('youtube.com');
  });
});

describe('Claude bridge', () => {
  const send = async (cmd: object) => handleBridgeCommand(JSON.stringify(cmd));

  beforeAll(async () => {
    launcher.replace({...createDefaultState()});
    await reloadApps();
    runtime.set({overlays: []});
  });

  it('answers help and ping', async () => {
    expect((await send({cmd: 'ping'})).pong).toBe(true);
    expect((await send({cmd: 'help'})).commands).toBeTruthy();
  });

  it('refuses unknown commands and apps', async () => {
    expect((await send({cmd: 'nope'})).ok).toBe(false);
    const r = await send({cmd: 'hide', app: 'NotAnApp'});
    expect(r.ok).toBe(false);
    expect(String(r.error)).toContain('NotAnApp');
  });

  it('lists apps by category and colour', async () => {
    const shop = (await send({cmd: 'list_apps', category: 'Shopping'})).apps as {name: string}[];
    expect(shop.map(a => a.name)).toEqual(expect.arrayContaining(['Amazon Shopping', 'SHEIN', 'Temu']));
    const red = (await send({cmd: 'list_apps', color: 'red'})).apps as {name: string}[];
    expect(red.map(a => a.name).sort()).toEqual(['Netflix', 'YouTube']);
  });

  it('builds a folder on the home screen', async () => {
    const r = await send({cmd: 'create_folder', name: 'Shop', apps: ['Amazon', 'shein', 'com.einnovation.temu'], index: 4});
    expect(r.ok).toBe(true);
    const s = launcher.get();
    const folder = s.folders[r.id as string];
    expect(folder.apps).toHaveLength(3);
    expect(s.home[4]).toEqual({type: 'folder', id: r.id});
  });

  it('creates a category and assigns apps to it', async () => {
    expect((await send({cmd: 'create_category', name: 'Watch', emoji: '📺'})).ok).toBe(true);
    expect((await send({cmd: 'assign_category', apps: ['Netflix', 'YouTube'], category: 'watch'})).ok).toBe(true);
    const listed = (await send({cmd: 'list_apps', category: 'Watch'})).apps as {name: string}[];
    expect(listed.map(a => a.name).sort()).toEqual(['Netflix', 'YouTube']);
    expect((await send({cmd: 'delete_category', category: 'Watch'})).ok).toBe(true);
    expect(launcher.get().categories.some(c => c.name === 'Watch')).toBe(false);
  });

  it('changes settings and resizes the grid', async () => {
    const r = await send({cmd: 'set_settings', patch: {theme: 'dark', homeColumns: 5, bridge: {enabled: false}}});
    expect(r.ok).toBe(true);
    const s = launcher.get();
    expect(s.settings.theme).toBe('dark');
    expect(s.home).toHaveLength(5 * s.settings.homeRows);
    expect(s.settings.bridge.enabled).toBe(createDefaultState().settings.bridge.enabled);
  });

  it('turns app names in gestures into app keys', async () => {
    await send({cmd: 'set_settings', patch: {gestures: {doubleTap: {type: 'app', app: 'Camera'}}}});
    const g = launcher.get().settings.gestures;
    expect(g.doubleTap).toEqual({type: 'app', app: 'com.android.camera/com.android.camera.Main'});
    expect(g.swipeDown.type).toBe(createDefaultState().settings.gestures.swipeDown.type);
  });

  it('sets the home grid and dock', async () => {
    expect((await send({cmd: 'set_home', items: ['WhatsApp', null, {folder: 'Shop'}]})).ok).toBe(true);
    const s = launcher.get();
    expect(s.home[0]).toEqual({type: 'app', key: mockApps[3].key});
    expect(s.home[1]).toBeNull();
    expect(s.home[2]?.type).toBe('folder');
    expect((await send({cmd: 'set_dock', apps: ['YouTube', 'Camera']})).ok).toBe(true);
    expect(launcher.get().dock.slice(0, 2)).toEqual([mockApps[4].key, mockApps[5].key]);
  });

  it('saves a safety backup before destructive commands and can restore it', async () => {
    const homeBefore = launcher.get().home;
    const dockBefore = launcher.get().dock;
    const reset = await send({cmd: 'reset_home'});
    expect(reset.ok).toBe(true);
    expect(String(reset.backup)).toContain('reset_home');
    expect(launcher.get().home.every(c => c === null)).toBe(true);

    expect(((await send({cmd: 'list_backups'})).backups as {name: string}[])[0].name).toBe(reset.backup);

    const restored = await send({cmd: 'restore_backup'});
    expect(restored.ok).toBe(true);
    expect(restored.restored).toBe(reset.backup);
    expect(String(restored.undo)).toContain('before-restore');
    expect(launcher.get().home).toEqual(homeBefore);
    expect(launcher.get().dock).toEqual(dockBefore);
    // The bridge's own settings are never swapped out by a restore.
    expect(launcher.get().settings.bridge).toEqual(createDefaultState().settings.bridge);

    expect((await send({cmd: 'delete_folder', folder: 'Shop'})).backup).toBeTruthy();
    expect((await send({cmd: 'restore_backup', name: 'auto-999-nope.json'})).ok).toBe(false);
  });

  it('hides, renames and exports without the token', async () => {
    await send({cmd: 'hide', app: 'Calculator'});
    await send({cmd: 'rename_app', app: 'WhatsApp', name: 'Chats'});
    const state = (await send({cmd: 'export_layout'})).state as {hidden: string[]; renames: Record<string, string>; settings: {bridge: {token: string}}};
    expect(state.hidden).toContain(mockApps[6].key);
    expect(state.renames[mockApps[3].key]).toBe('Chats');
    expect(state.settings.bridge.token).toBe('');
    // A renamed app is still found by its new name.
    expect((await send({cmd: 'get_app', app: 'Chats'})).ok).toBe(true);
  });

  it('reports usage by app and by hour, read-only', async () => {
    const hours = (h: Record<number, number>) => Array.from({length: 24}, (_, i) => h[i] ?? 0);
    launcher.set({
      usage: {
        [mockApps[4].key]: {count: 5, last: 1700000000000, hours: hours({21: 4, 22: 1})},
        [mockApps[1].key]: {count: 2, last: 1700000000000, hours: hours({9: 2})},
      },
    });
    const before = JSON.stringify(launcher.get());
    const r = await send({cmd: 'get_usage'});
    expect(r.ok).toBe(true);
    const apps = r.apps as {name: string; count: number; hours: number[]}[];
    expect(apps.map(x => x.name)).toEqual(['YouTube', 'SHEIN']);
    expect(apps[0].hours[21]).toBe(4);
    const byHour = r.byHour as {hour: number; total: number; top: {name: string}[]}[];
    expect(byHour).toHaveLength(24);
    expect(byHour[21].top[0].name).toBe('YouTube');
    expect(byHour[9].total).toBe(2);
    expect((r.totals as {opens: number}).opens).toBe(7);
    expect(((await send({cmd: 'get_usage', app: 'shein'})).apps as unknown[]).length).toBe(1);
    expect(JSON.stringify(launcher.get())).toBe(before);
  });
});

describe('wallpaper', () => {
  const sheet = () => runtime.get().overlays[runtime.get().overlays.length - 1] as unknown as {title: string; onPick: (v: string) => Promise<void>};

  it('asks where to put a photo before setting it', async () => {
    const native = jest.requireMock('../specs/NativeLancher').default as Record<string, unknown>;
    const set = jest.fn(() => Promise.resolve(true));
    Object.assign(native, {pickImage: () => Promise.resolve('content://photo/1'), setWallpaperFromSource: set, haptic: () => {}});
    runtime.set({overlays: []});
    chooseWallpaper();
    await sheet().onPick('photo');
    expect(sheet().title).toBe('Set it on');
    await sheet().onPick('both');
    expect(set).toHaveBeenCalledWith('content://photo/1', 'both');
    runtime.set({overlays: [], toast: null});
  });
});

describe('clock style', () => {
  it('offers every style and marks the current one', () => {
    runtime.set({overlays: []});
    updateSettings({clockStyle: 'analog'});
    chooseClockStyle();
    const sheet = runtime.get().overlays[0] as unknown as {options: {value: string; hint?: string}[]; onPick: (v: string) => void};
    expect(sheet.options.map(o => o.value)).toEqual(['big', 'stacked', 'analog', 'minimal', 'none']);
    expect(sheet.options.filter(o => o.hint).map(o => o.value)).toEqual(['analog']);
    sheet.onPick('stacked');
    expect(launcher.get().settings.clockStyle).toBe('stacked');
    runtime.set({overlays: [], toast: null});
  });
});
