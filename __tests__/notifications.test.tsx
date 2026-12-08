/**
 * Notifications in the long-press menu: chats grouped per conversation, reply from the menu,
 * the app's own buttons, and the "give access" prompt.
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import type {AppInfo, AppNotification, AppNotifications} from '../src/types';
import {cardMessages, initials, otherActions, showSenders, timeAgo, withSent} from '../src/utils/notifications';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

const mockWhatsApp: AppInfo = {
  key: 'com.whatsapp/com.whatsapp.Main',
  pkg: 'com.whatsapp',
  activity: 'com.whatsapp.Main',
  label: 'WhatsApp',
  icon: 'file:///icon.png',
  color: '#25d366',
  colors: ['green'],
  sysCategory: 'social',
  installed: 0,
  updated: 0,
  system: false,
  work: false,
};

jest.mock('../specs/NativeLancher', () => {
  const fns: Record<string, unknown> = {
    loadState: () => '',
    getApps: () => Promise.resolve(JSON.stringify([mockWhatsApp])),
    getSystemInfo: () => JSON.stringify({battery: 80, defaultLauncher: true, sdk: 35}),
    getMaterialColors: () => '{}',
    getShortcuts: () => Promise.resolve('[]'),
    getNotifications: jest.fn(),
    notificationAction: jest.fn(() => Promise.resolve(true)),
    openNotification: jest.fn(() => true),
    dismissNotification: jest.fn(() => true),
    launchApp: jest.fn(() => Promise.resolve(true)),
  };
  return {
    __esModule: true,
    fns,
    default: new Proxy(fns, {
      get: (target, key: string) => (key in target ? target[key] : () => Promise.resolve('')),
    }),
  };
});

const mockNative = jest.requireMock('../specs/NativeLancher').fns as Record<string, jest.Mock>;

import App from '../src/App';
import {reloadApps} from '../src/bootstrap';
import {closeAllOverlays, launcher, openOverlay, runtime, updateSettings} from '../src/store/store';

const NOW = Date.now();
const actions = [
  {index: 0, title: 'Reply', reply: true, choices: [], kind: 'reply' as const},
  {index: 1, title: 'Mark as read', reply: false, choices: [], kind: 'markRead' as const},
];
const mum: AppNotification = {
  key: '0|com.whatsapp|1|mum',
  time: NOW - 3 * 60000,
  title: 'Mum',
  text: 'Are you coming for dinner?',
  subText: '',
  group: false,
  clearable: true,
  canOpen: true,
  messages: [
    {sender: 'Mum', text: 'Hi love', time: NOW - 5 * 60000, me: false},
    {sender: 'Mum', text: 'Are you coming for dinner?', time: NOW - 3 * 60000, me: false},
  ],
  lines: [],
  actions,
};
const uni: AppNotification = {
  ...mum,
  key: '0|com.whatsapp|2|uni',
  title: 'Uni friends',
  group: true,
  messages: [
    {sender: 'Sara', text: 'Exam moved to Friday', time: NOW - 60000, me: false},
    {sender: 'Omar', text: 'Finally', time: NOW - 30000, me: false},
  ],
};
const both: AppNotifications = {access: true, items: [mum, uni]};

const flush = (ms = 0) => new Promise<void>(r => setTimeout(r, ms));
let root: ReactTestRenderer.ReactTestRenderer;
const text = () => JSON.stringify(root.toJSON());

/** Presses the nearest pressable around the text. */
function press(label: string) {
  const node = root.root.findAll(n => n.props.children === label)[0];
  if (!node) {
    throw new Error(`No "${label}" on screen`);
  }
  let p: ReactTestRenderer.ReactTestInstance | null = node;
  while (p && !p.props.onPress) {
    p = p.parent;
  }
  p!.props.onPress();
}

async function openMenu(data: AppNotifications) {
  mockNative.getNotifications.mockImplementation(() => Promise.resolve(JSON.stringify(data)));
  // The menu from before eases out first.
  await ReactTestRenderer.act(async () => {
    closeAllOverlays();
    await flush(300);
  });
  await ReactTestRenderer.act(async () => {
    openOverlay({type: 'appMenu', key: mockWhatsApp.key, area: 'drawer'});
    await flush();
  });
}

beforeAll(async () => {
  await ReactTestRenderer.act(async () => {
    root = ReactTestRenderer.create(<App />);
    await reloadApps();
    await flush();
  });
});

afterAll(() => {
  ReactTestRenderer.act(() => root.unmount());
});

beforeEach(() => jest.clearAllMocks());

describe('helpers', () => {
  it('formats times', () => {
    expect(timeAgo(NOW - 20000, NOW)).toBe('now');
    expect(timeAgo(NOW - 5 * 60000, NOW)).toBe('5m');
    expect(timeAgo(0, NOW)).toBe('');
  });

  it('falls back to inbox lines, then plain text', () => {
    expect(cardMessages({...mum, messages: [], lines: ['a', 'b']}).map(m => m.text)).toEqual(['a', 'b']);
    expect(cardMessages({...mum, messages: []}).map(m => m.text)).toEqual(['Are you coming for dinner?']);
  });

  it('puts "Mark as read" first among the other buttons', () => {
    const acts = [
      {index: 3, title: 'Mute', reply: false, choices: [], kind: 'other' as const},
      ...actions,
    ];
    expect(otherActions({...mum, actions: acts}).map(a => a.title)).toEqual(['Mark as read', 'Mute']);
  });

  it('adds your reply to the card', () => {
    const n = withSent({...mum, messages: []}, 'Yes!', NOW);
    expect(n.messages.map(m => [m.text, m.me])).toEqual([
      ['Are you coming for dinner?', false],
      ['Yes!', true],
    ]);
  });

  it('makes initials and decides when to show senders', () => {
    expect(initials('Mum')).toBe('M');
    expect(initials('uni friends')).toBe('UF');
    expect(initials('- (work) Sam')).toBe('WS');
    expect(initials('')).toBe('?');
    expect(showSenders(mum)).toBe(false);
    expect(showSenders(uni)).toBe(true);
  });
});

describe('the long-press menu', () => {
  it('shows each chat with its messages and buttons', async () => {
    await openMenu(both);
    expect(mockNative.getNotifications).toHaveBeenCalledWith('com.whatsapp');
    const t = text();
    expect(t).toContain('NOTIFICATIONS · ');
    expect(t).toContain('Mum');
    expect(t).toContain('Are you coming for dinner?');
    expect(t).toContain('Uni friends');
    expect(t).toContain('Sara');
    expect(t).toContain('Exam moved to Friday');
    expect(t).toContain('Mark as read');
    expect(t).toContain('Add to home');
  });

  it('replies from the menu without opening the app', async () => {
    await openMenu(both);
    await ReactTestRenderer.act(async () => {
      press('↩ Reply');
      await flush();
    });
    // Only that chat is left on screen while typing, and the other menu buttons step aside.
    expect(text()).not.toContain('Uni friends');
    expect(text()).not.toContain('Add to home');
    const input = root.root.find(n => n.props.placeholder === 'Reply to Mum' && !!n.props.onChangeText);
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText('On my way');
      await flush();
    });
    await ReactTestRenderer.act(async () => {
      root.root.find(n => n.props.placeholder === 'Reply to Mum' && !!n.props.onSubmitEditing).props.onSubmitEditing();
      await flush();
    });
    expect(mockNative.notificationAction).toHaveBeenCalledWith(mum.key, 0, 'On my way');
    expect(mockNative.openNotification).not.toHaveBeenCalled();
    expect(text()).toContain('On my way');

    await ReactTestRenderer.act(async () => {
      press('Done');
      await flush();
    });
    expect(text()).toContain('Uni friends');
    expect(text()).toContain('Add to home');
  });

  it('runs "Mark as read" and drops the card', async () => {
    await openMenu(both);
    mockNative.getNotifications.mockImplementation(() =>
      Promise.resolve(JSON.stringify({access: true, items: [uni]})),
    );
    await ReactTestRenderer.act(async () => {
      press('Mark as read');
      await flush(200);
    });
    expect(mockNative.notificationAction).toHaveBeenCalledWith(mum.key, 1, null);
    expect(text()).not.toContain('Are you coming for dinner?');
    expect(text()).toContain('Uni friends');
  });

  it('opens the chat when a card is tapped', async () => {
    await openMenu({access: true, items: [mum]});
    await ReactTestRenderer.act(async () => {
      press('Hi love');
      await flush();
    });
    expect(mockNative.openNotification).toHaveBeenCalledWith(mum.key);
    expect(runtime.get().overlays).toHaveLength(0);
  });

  it('asks for notification access when it is off', async () => {
    await openMenu({access: false, items: []});
    expect(text()).toContain('See notifications and reply here');
  });

  it('shows nothing extra when there are no notifications or it is switched off', async () => {
    await openMenu({access: true, items: []});
    expect(text()).not.toContain('NOTIFICATIONS');
    await ReactTestRenderer.act(async () => updateSettings({menuNotifications: false}));
    await openMenu(both);
    expect(text()).not.toContain('Mum');
    expect(launcher.get().settings.menuNotifications).toBe(false);
  });
});
