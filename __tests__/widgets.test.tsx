/** Custom widgets, the widget panel and their bridge commands, with the native module mocked. */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type {MediaInfo} from '../src/types';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

jest.mock('../specs/NativeLancher', () => {
  const stub: Record<string, unknown> = {
    loadState: () => '',
    getApps: () => Promise.resolve('[]'),
    getSystemInfo: () => JSON.stringify({battery: 80, charging: false, notificationAccess: true}),
    getMaterialColors: () => '{}',
    getBadges: () => '{}',
    getMedia: () => '{"media":null}',
    getWidgetProviders: () => Promise.resolve('[]'),
  };
  return {
    __esModule: true,
    default: new Proxy(stub, {
      get: (target, key: string) => (key in target ? target[key] : () => Promise.resolve('')),
    }),
  };
});

import App from '../src/App';
import {handleBridgeCommand} from '../src/bridge';
import {addWidgetEntry, goHome, runGesture} from '../src/store/actions';
import {createDefaultState} from '../src/store/defaults';
import {closePanel, openPanel, panelItems} from '../src/store/panel';
import {closeAllOverlays, launcher, normalizeState, runtime} from '../src/store/store';
import {widgetDocument, widgetShown} from '../src/utils/widgetDoc';
import {deleteCustomWidget, ownWidgets, putOnPanel, setMedia, widgetMessage} from '../src/widgets';
import {NOW_PLAYING_NAME, nowPlayingWidget} from '../src/widgetTemplates/nowPlaying';
import {NEW_APPS_NAME} from '../src/widgetTemplates/newApps';
import {newApps} from '../src/utils/newApps';

const flush = () => new Promise<void>(r => setTimeout(r, 0));

const media: MediaInfo = {
  pkg: 'player',
  app: 'Player',
  title: 'Song',
  artist: 'Band',
  art: '',
  playing: true,
  position: 0,
  duration: 1000,
  updatedAt: 0,
  speed: 1,
  canPrevious: true,
  canNext: true,
  canSeek: true,
};

const bridge = async (cmd: Record<string, unknown>) => {
  let result: any;
  await ReactTestRenderer.act(async () => {
    result = await handleBridgeCommand(JSON.stringify(cmd));
  });
  return result;
};

const reset = () => {
  closeAllOverlays();
  launcher.replace(createDefaultState());
  runtime.set({media: null, dismissedWidgets: [], widgetErrors: {}, panel: null, panelEdit: false});
};

describe('upgrading from a version without the panel', () => {
  const old = (swipeLeft: string, swipeRight: string) =>
    normalizeState({version: 1, settings: {gestures: {swipeLeft: {type: swipeLeft}, swipeRight: {type: swipeRight}}}});

  it('adds Now playing and takes a free swipe', () => {
    const s = old('none', 'search');
    expect(s.customWidgets.map(w => w.name)).toEqual([NOW_PLAYING_NAME, NEW_APPS_NAME]);
    expect(s.settings.gestures.swipeLeft.type).toBe('panel');
    expect(s.settings.gestures.swipeRight.type).toBe('search');
  });

  it('never replaces a swipe that is in use', () => {
    const s = old('drawer', 'search');
    expect(s.settings.gestures.swipeLeft.type).toBe('drawer');
    expect(s.settings.gestures.swipeRight.type).toBe('search');
  });

  it('does not bring a deleted widget back later', () => {
    const s = normalizeState({version: 2, customWidgets: []});
    expect(s.customWidgets.map(w => w.name)).not.toContain(NOW_PLAYING_NAME);
  });
});

describe('the widget page', () => {
  it('gets the lancher object whether it is a fragment or a document', () => {
    for (const html of ['<b>x</b>', '<html><head></head><body></body></html>', '<html lang="en"><body></body></html>']) {
      const page = widgetDocument(html);
      expect(page.indexOf('window.lancher')).toBeGreaterThan(-1);
      expect(page).toContain("frame-src 'none'");
    }
  });

  it('shows by its rule', () => {
    const w = nowPlayingWidget();
    expect(widgetShown(w, null, false, [])).toBe(false);
    expect(widgetShown(w, media, false, [])).toBe(true);
    expect(widgetShown({...w, showWhen: 'playing'}, {...media, playing: false}, false, [])).toBe(false);
    expect(widgetShown({...w, showWhen: 'charging'}, null, true, [])).toBe(true);
    expect(widgetShown(w, media, false, [w.id])).toBe(false);
    expect(widgetShown({...w, enabled: false}, media, false, [])).toBe(false);
  });

  it('can be swiped away until something starts playing again', () => {
    reset();
    setMedia(media);
    widgetMessage('cw_nowplaying', '{"type":"hide"}');
    expect(runtime.get().dismissedWidgets).toEqual(['cw_nowplaying']);
    setMedia({...media, playing: false});
    expect(runtime.get().dismissedWidgets).toHaveLength(1);
    setMedia(media);
    expect(runtime.get().dismissedWidgets).toEqual([]);
  });
});

describe('bridge widget commands', () => {
  beforeAll(reset);

  it('creates, edits, moves and deletes a widget', async () => {
    const made = await bridge({cmd: 'create_widget', name: 'Hello', html: '<p>Hi there</p>', position: 'panel', width: 'half'});
    expect(made.ok).toBe(true);
    expect(made.widget).toMatchObject({name: 'Hello', position: 'panel', width: 'half', showWhen: 'always', height: 140});

    expect((await bridge({cmd: 'create_widget', name: 'hello', html: '<p/>'})).ok).toBe(false);
    expect((await bridge({cmd: 'create_widget', name: 'Bad', html: '<p/>', position: 'middle'})).error).toContain('position');

    const edited = await bridge({cmd: 'update_widget', widget: 'Hello', edits: [{find: 'Hi there', replace: 'Bye $& now'}]});
    expect(edited.ok).toBe(true);
    expect((await bridge({cmd: 'get_widget', widget: 'Hello'})).widget.html).toBe('<p>Bye $& now</p>');
    expect((await bridge({cmd: 'update_widget', widget: 'Hello', edits: [{find: 'missing', replace: ''}]})).ok).toBe(false);

    expect((await bridge({cmd: 'update_widget', widget: 'Hello', height: 5000})).widget.height).toBe(900);
    expect((await bridge({cmd: 'list_widgets'})).panel).toEqual(['Hello']);
    expect((await bridge({cmd: 'delete_widget', widget: 'Hello'})).ok).toBe(true);
    expect(launcher.get().customWidgets.map(w => w.name)).toEqual([NOW_PLAYING_NAME]);
    expect(launcher.get().panelOrder).toEqual([]);
  });

  it('keeps the panel order across custom and app widgets', async () => {
    reset();
    addWidgetEntry(7, 'a/b', 'Clock', 120, 'panel', 'half');
    await bridge({cmd: 'update_widget', widget: NOW_PLAYING_NAME, position: 'panel'});
    expect(panelItems(launcher.get()).map(i => i.key)).toEqual(['w:7', 'c:cw_nowplaying']);
    await bridge({cmd: 'update_widget', widget: NOW_PLAYING_NAME, index: 0});
    expect(panelItems(launcher.get()).map(i => i.key)).toEqual(['c:cw_nowplaying', 'w:7']);
    await bridge({cmd: 'update_widget', widget: 7, position: 'home', height: 200});
    expect(panelItems(launcher.get()).map(i => i.key)).toEqual(['c:cw_nowplaying']);
    expect(launcher.get().widgets[0]).toMatchObject({place: 'home', height: 200});
  });
});

describe('the widget panel', () => {
  let root: ReactTestRenderer.ReactTestRenderer;
  const text = () => JSON.stringify(root.toJSON());
  const act = (fn: () => void) =>
    ReactTestRenderer.act(async () => {
      fn();
      await flush();
    });

  beforeAll(async () => {
    jest.useFakeTimers({doNotFake: ['setTimeout', 'setImmediate', 'queueMicrotask', 'nextTick']});
    reset();
    await act(() => {
      root = ReactTestRenderer.create(<App />);
    });
    await act(closeAllOverlays);
  });

  afterAll(() => {
    ReactTestRenderer.act(() => root.unmount());
    jest.useRealTimers();
  });

  it('opens from the swipe and from the side that swipe leaves free', async () => {
    await act(() => runGesture(launcher.get().settings.gestures.swipeLeft, 'right'));
    expect(runtime.get().panel).toMatchObject({open: true, side: 'right'});
    expect(text()).toContain('Your widget screen');
    await act(() => goHome());
    expect(runtime.get().panel?.open).toBe(false);
  });

  it('shows both kinds of widget and their edit handles', async () => {
    const errors: unknown[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...a) => errors.push(a));
    await act(() => {
      addWidgetEntry(9, 'a/b', 'Calendar', 200, 'panel', 'half');
      launcher.set(s => ({customWidgets: s.customWidgets.map(w => ({...w, position: 'panel' as const}))}));
      openPanel();
    });
    // Now playing waits for media; the app widget is there.
    expect(text()).toContain('LancherWidgetView');
    expect(text()).not.toContain('LancherHtmlView');
    await act(() => setMedia(media));
    expect(text()).toContain('LancherHtmlView');
    await act(() => runtime.set({panelEdit: true}));
    expect(text()).toContain('Half width');
    expect(text()).toContain('Full width');
    expect(text()).toContain('Drag the round corner');
    await act(() => closePanel(false));
    expect(runtime.get().panelEdit).toBe(false);
    spy.mockRestore();
    expect(errors).toEqual([]);
  });

  it('puts Now playing on the home screen when media starts', async () => {
    await act(() => {
      reset();
      setMedia(null);
    });
    expect(text()).not.toContain('LancherHtmlView');
    await act(() => setMedia(media));
    expect(text()).toContain('LancherHtmlView');
  });
});

describe('new apps', () => {
  const app = (pkg: string, installed: number, extra: Record<string, unknown> = {}) =>
    ({key: `${pkg}/Main`, pkg, label: pkg, installed, system: false, work: false, icon: `file:///data/files/icons/${pkg}.png`, ...extra}) as any;

  it('lists installs newest first, without system or hidden apps', () => {
    const list = newApps(
      [app('old', 1), app('sys', 9, {system: true}), app('secret', 8), app('new', 5), app('new', 5, {key: 'new/Second'})],
      ['secret/Main'],
      {'old/Main': 'Renamed'},
      {},
    );
    expect(list.map(a => a.name)).toEqual(['new', 'Renamed']);
    expect(list[0].icon).toBe('https://widget.lancher.local/icons/new.png');
  });

  it('joins the panel of an existing layout once', () => {
    const upgraded = normalizeState({version: 2, customWidgets: [], panelOrder: []});
    expect(panelItems(upgraded).map(i => i.custom?.name)).toEqual([NEW_APPS_NAME]);
    const removed = normalizeState({...upgraded, customWidgets: []});
    expect(removed.customWidgets).toEqual([]);
  });
});

describe('the panel add list', () => {
  const rows = () => ownWidgets(launcher.get().customWidgets).map(o => [o.widget.name, o.saved]);
  const onPanel = () => panelItems(launcher.get()).map(i => i.custom?.name);

  it('offers built-in widgets again after they are deleted, and moves home ones over', () => {
    reset();
    expect(rows()).toEqual([[NEW_APPS_NAME, false], [NOW_PLAYING_NAME, true]]);

    const add = ownWidgets(launcher.get().customWidgets)[0];
    putOnPanel(add.widget, add.saved);
    expect(onPanel()).toEqual([NEW_APPS_NAME]);

    putOnPanel(launcher.get().customWidgets[0], true);
    expect(onPanel()).toEqual([NEW_APPS_NAME, NOW_PLAYING_NAME]);

    deleteCustomWidget(launcher.get().customWidgets.find(w => w.name === NEW_APPS_NAME)!.id);
    expect(rows()).toEqual([[NEW_APPS_NAME, false], [NOW_PLAYING_NAME, true]]);
  });
});

describe('Termux actions', () => {
  const Native = jest.requireMock('../specs/NativeLancher').default as Record<string, unknown>;

  beforeEach(() => runtime.set({actions: {}}));

  it('runs a named action from a widget and records the result', async () => {
    const calls: string[] = [];
    const real = Object.getOwnPropertyDescriptor(Native, 'runTermuxAction');
    (Native as any).runTermuxAction = (name: string) => {
      calls.push(name);
      return Promise.resolve(JSON.stringify({ok: true, code: 0, stdout: 'server up\n'}));
    };
    widgetMessage('cw_x', '{"type":"run","name":"restart-phone"}');
    expect(runtime.get().actions['restart-phone'].status).toBe('running');
    await flush();
    await flush();
    expect(calls).toEqual(['restart-phone']);
    expect(runtime.get().actions['restart-phone']).toMatchObject({status: 'ok', code: 0, output: 'server up'});
    if (real) Object.defineProperty(Native, 'runTermuxAction', real);
    else delete (Native as any).runTermuxAction;
  });

  it('refuses anything that is not a plain name', async () => {
    const res = await bridge({cmd: 'run_action', name: 'rm -rf ~'});
    expect(res.ok).toBe(false);
    expect(runtime.get().actions).toEqual({});
  });

  it('gives widgets lancher.run', () => {
    expect(widgetDocument('<p>x</p>')).toContain("run: function(name)");
  });
});
