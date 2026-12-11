/**
 * Render smoke test: mounts the whole launcher with the native module mocked and
 * opens every screen and panel, so a crash shows up here before it reaches the phone.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type {AppInfo} from '../src/types';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const mockApp = (label: string, pkg: string, extra: Partial<AppInfo> = {}): AppInfo => ({
  key: `${pkg}/${pkg}.Main`,
  pkg,
  activity: `${pkg}.Main`,
  label,
  icon: 'file:///icon.png',
  color: '#336699',
  colors: ['blue'],
  sysCategory: null,
  installed: Date.now(),
  updated: Date.now(),
  system: false,
  work: false,
  ...extra,
});

const mockApps: AppInfo[] = [
  mockApp('Amazon Shopping', 'com.amazon.mShop.android.shopping'),
  mockApp('WhatsApp', 'com.whatsapp', {sysCategory: 'social', colors: ['green']}),
  mockApp('YouTube', 'com.google.android.youtube', {colors: ['red']}),
  mockApp('Phone', 'com.android.dialer'),
  mockApp('Camera', 'com.android.camera'),
];

jest.mock('../specs/NativeLancher', () => {
  const stub: Record<string, unknown> = {
    loadState: () => '',
    getApps: () => Promise.resolve(JSON.stringify(mockApps)),
    getSystemInfo: () => JSON.stringify({battery: 80, charging: false, defaultLauncher: true, sdk: 35}),
    getMaterialColors: () => '{}',
    getShortcuts: () => Promise.resolve('[]'),
    getIconPacks: () => Promise.resolve('[]'),
    getWidgetProviders: () => Promise.resolve('[]'),
    searchContacts: () => Promise.resolve('[]'),
  };
  return {
    __esModule: true,
    default: new Proxy(stub, {
      get: (target, key: string) => (key in target ? target[key] : () => Promise.resolve('')),
    }),
  };
});

import App from '../src/App';
import {reloadApps} from '../src/bootstrap';
import {closeDrawer, createFolder, openDrawer} from '../src/store/actions';
import type {Overlay} from '../src/store/store';
import {closeAllOverlays, launcher, openOverlay, runtime} from '../src/store/store';

const flush = () => new Promise<void>(r => setTimeout(r, 0));

let root: ReactTestRenderer.ReactTestRenderer;

beforeAll(async () => {
  jest.useFakeTimers({doNotFake: ['setTimeout', 'setImmediate', 'queueMicrotask', 'nextTick']});
  await ReactTestRenderer.act(async () => {
    root = ReactTestRenderer.create(<App />);
    await reloadApps();
    await flush();
  });
});

afterAll(() => {
  ReactTestRenderer.act(() => root.unmount());
  jest.useRealTimers();
});

const text = () => JSON.stringify(root.toJSON());

it('shows the home screen and the welcome panel on first start', () => {
  expect(runtime.get().apps).toHaveLength(mockApps.length);
  expect(text()).toContain('Start');
});

it('opens the drawer and lists the apps', async () => {
  await ReactTestRenderer.act(async () => {
    closeAllOverlays();
    openDrawer();
    await flush();
  });
  expect(text()).toContain('WhatsApp');
});

it('closes the drawer on a swipe down, but not on a small nudge', async () => {
  const pull = () => root.root.find(n => typeof n.props.onPullEnd === 'function');
  expect(runtime.get().drawerOpen).toBe(true);
  await ReactTestRenderer.act(async () => {
    pull().props.onPull({nativeEvent: {dy: 6, vy: 0}});
    pull().props.onPullEnd({nativeEvent: {dy: 6, vy: 0.05}});
    await flush();
  });
  expect(runtime.get().drawerOpen).toBe(true);
  await ReactTestRenderer.act(async () => {
    pull().props.onPull({nativeEvent: {dy: 40, vy: 0}});
    pull().props.onPullEnd({nativeEvent: {dy: 60, vy: 0.9}});
    await flush();
  });
  expect(runtime.get().drawerOpen).toBe(false);
  await ReactTestRenderer.act(async () => {
    openDrawer();
    await flush();
  });
});

const hosts = (name: string) => root.root.findAll(n => (n.type as unknown) === name);

it('gives the native grid every app A to Z, and the order to show', () => {
  const grid = hosts('LancherAppGrid')[0].props;
  const names = (JSON.parse(grid.apps) as {l: string}[]).map(a => a.l);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  expect(JSON.parse(grid.order)).toHaveLength(mockApps.length);
});

it('hands the grid nothing new when the drawer opens', async () => {
  const props = () => hosts('LancherAppGrid')[0].props as Record<string, unknown>;
  await ReactTestRenderer.act(async () => {
    closeDrawer();
    await flush();
  });
  const before = props();
  await ReactTestRenderer.act(async () => {
    openDrawer();
    await flush();
  });
  const changed = ['apps', 'order', 'gridStyle', 'badges', 'resetToken'].filter(k => props()[k] !== before[k]);
  expect(changed).toEqual([]);
});

it('dims the suggestions only while a letter is held', async () => {
  const strip = () => hosts('LancherAzStrip')[0].props;
  await ReactTestRenderer.act(async () => {
    strip().onScrubStart({nativeEvent: {letter: ''}});
    strip().onScrub({nativeEvent: {letter: 'W'}});
  });
  expect(runtime.get().scrub).toBe('W');
  await ReactTestRenderer.act(async () => {
    strip().onScrub({nativeEvent: {letter: ''}});
  });
  expect(runtime.get().scrub).toBeNull();
});

const folderId = () => Object.keys(launcher.get().folders)[0];

const overlays: [string, () => Overlay][] = [
  ['settings', () => ({type: 'settings'})],
  ...['appearance', 'home', 'drawer', 'gestures', 'search', 'badges', 'claude', 'backup', 'updates', 'about'].map(
    p => [`settings/${p}`, () => ({type: 'settings', page: p})] as [string, () => Overlay],
  ),
  ['categories', () => ({type: 'categories'})],
  ['new category', () => ({type: 'categoryEdit', id: null})],
  ['edit category', () => ({type: 'categoryEdit', id: 'shopping'})],
  ['app categories', () => ({type: 'appCategories', key: mockApps[1].key})],
  ['app menu', () => ({type: 'appMenu', key: mockApps[1].key, area: 'drawer'})],
  ['folder', () => ({type: 'folder', id: folderId()})],
  ['icon editor', () => ({type: 'iconEditor', key: mockApps[2].key})],
  ['widgets', () => ({type: 'widgets'})],
  ['widget picker', () => ({type: 'widgetPicker'})],
  ['home menu', () => ({type: 'homeMenu'})],
  ['welcome', () => ({type: 'welcome'})],
  ['prompt', () => ({type: 'prompt', title: 'Name', onSubmit: () => {}})],
  ['choice', () => ({type: 'choice', title: 'Pick', options: [{label: 'A', value: 'a'}], onPick: () => {}})],
  ['colour choice', () => ({
    type: 'choice',
    title: 'Colour',
    options: ['#111111', '#222222', '#333333', '#444444', '#555555'].map(c => ({label: c, value: c})),
    onPick: () => {},
  })],
  ['app picker', () => ({type: 'appPicker', title: 'Apps', multi: true, onDone: () => {}})],
];

describe('every panel renders', () => {
  beforeAll(async () => {
    await ReactTestRenderer.act(async () => {
      createFolder('Mine', [mockApps[0].key, mockApps[3].key]);
      await flush();
    });
  });

  it.each(overlays)('%s', async (_name, make) => {
    const errors: unknown[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...a) => errors.push(a));
    await ReactTestRenderer.act(async () => {
      closeAllOverlays();
      openOverlay(make());
      await flush();
    });
    spy.mockRestore();
    expect(runtime.get().overlays).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});

it('runs a search with maths, colour and category words', async () => {
  await ReactTestRenderer.act(async () => {
    closeAllOverlays();
    openDrawer(true);
    await flush();
  });
  const input = root.root.findAll(n => n.props.placeholder && String(n.props.placeholder).toLowerCase().includes('search'))[0];
  expect(input).toBeTruthy();
  const expectations: [string, string][] = [
    ['12*7', '84'],
    ['red', 'YouTube'],
    ['shopping', 'Amazon Shopping'],
    ['yt cats', 'YouTube: cats'],
    ['wifi', 'Wi-Fi'],
  ];
  for (const [q, want] of expectations) {
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText(q);
      await flush();
    });
    expect(text()).toContain(want);
  }
});

describe('the updates page renders in every state', () => {
  const remote = {
    versionCode: 9,
    versionName: '0.2.0',
    sha: 'abc1234',
    date: '2026-12-08T08:00:00Z',
    notes: 'Faster drawer\n- New icon',
    apk: 'https://github.com/shinigami63/Lancher-js/releases/download/latest/Lancher.apk',
    size: 19_000_000,
    sha256: '',
  };
  const states: [string, string][] = [
    ['idle', 'Check for updates'],
    ['checking', 'Checking GitHub'],
    ['current', 'newest build'],
    ['available', 'Download and install'],
    ['permission', 'Allow from'],
    ['downloading', 'MB of'],
    ['installing', 'installer'],
    ['confirm', 'install screen'],
    ['error', 'Try again'],
  ];
  it.each(states)('%s', async (phase, want) => {
    const u = {phase, remote, done: 5_000_000, total: 19_000_000, checkedAt: Date.now(), message: 'Oops'};
    await ReactTestRenderer.act(async () => {
      closeAllOverlays();
      runtime.set({update: u as never});
      openOverlay({type: 'settings', page: 'updates'});
      await flush();
    });
    expect(text()).toContain(want);
  });

  it('shows the update banner on the main settings page', async () => {
    await ReactTestRenderer.act(async () => {
      closeAllOverlays();
      runtime.set({update: {phase: 'available', remote}});
      openOverlay({type: 'settings'});
      await flush();
    });
    expect(text()).toContain('Update ready: build ","9');
    expect(text()).toContain('Tap to install');
  });
});

it('opens the forecast panel, with and without a forecast', () => {
  ReactTestRenderer.act(() => {
    closeAllOverlays();
    openOverlay({type: 'weather'});
  });
  expect(text()).toContain('No forecast yet');
  const day = {date: '2026-12-08', code: 61, max: 18, min: 12, rain: 3, chance: 80, wind: 24, uv: 2, sunrise: '2026-12-08T06:30', sunset: '2026-12-08T16:29'};
  ReactTestRenderer.act(() => {
    runtime.set({
      weather: {
        temp: 15, code: 61, isDay: true, max: 18, min: 12, feels: 13, humidity: 60, time: '2026-12-08T12:30',
        hours: [{time: '2026-12-08T12:00', temp: 15, code: 61, isDay: true, chance: 80, rain: 1.2}],
        days: [day],
        unit: 'c',
        at: Date.now(),
      },
    });
  });
  expect(text()).toContain('Sunrise');
  expect(text()).toContain('about 1.2 mm');
  ReactTestRenderer.act(() => {
    closeAllOverlays();
    runtime.set({weather: null});
  });
});

it('shows alarms and calendar reminders apart, each with its own switch', () => {
  const at = Date.now() + 3600 * 1000;
  const set = (showAlarm: boolean, showCalendar: boolean) =>
    ReactTestRenderer.act(() => {
      runtime.set({system: {nextAlarm: at, nextReminder: {at, eventId: 7, begin: at, end: at}, calendar: true}});
      launcher.set(s => ({settings: {...s.settings, showAlarm, showCalendar}}));
    });
  set(true, true);
  expect(text()).toContain('icon-alarm-clock');
  expect(text()).toContain('icon-calendar-days');
  set(true, false);
  expect(text()).toContain('icon-alarm-clock');
  expect(text()).not.toContain('icon-calendar-days');
  set(false, true);
  expect(text()).not.toContain('icon-alarm-clock');
  expect(text()).toContain('icon-calendar-days');
});

it('moves one category per sideways swipe and stops at the first', async () => {
  await ReactTestRenderer.act(async () => {
    closeAllOverlays();
    runtime.set(r => ({homeEpoch: r.homeEpoch + 1, showHidden: false}));
    openDrawer();
    await flush();
  });
  const view = () => root.root.find(n => typeof n.props.onSwipe === 'function');
  const shown = () => JSON.parse(hosts('LancherAppGrid')[0].props.order).length;
  const swipe = (dy: number) =>
    ReactTestRenderer.act(() => view().props.onSwipe({nativeEvent: {dy, vy: 0}}));
  swipe(120);
  expect(shown()).toBe(mockApps.length);
  swipe(-120);
  expect(shown()).toBeLessThan(mockApps.length);
  swipe(120);
  expect(shown()).toBe(mockApps.length);
});
