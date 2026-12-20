import React, {useEffect, useState} from 'react';
import {PermissionsAndroid, Platform, Share, StyleSheet, View} from 'react-native';
import {refreshSystem, refreshWeather} from '../bootstrap';
import {allowCalendar} from '../calendar';
import {native} from '../native';
import {chooseWallpaper, CLOCK_STYLES, GESTURE_LABELS, openDrawer} from '../store/actions';
import {createDefaultState} from '../store/defaults';
import {
  closeOverlay,
  deepMerge,
  launcher,
  normalizeState,
  openOverlay,
  runtime,
  toast,
  updateSettings,
} from '../store/store';
import {useTheme} from '../theme';
import type {FontChoice, GestureAction, IconPackInfo, IconShape, Settings as S} from '../types';
import {PALETTE} from '../utils/colors';
import {SHORTCUT_HELP} from '../utils/search';
import {geocode} from '../utils/weather';
import {Icon, IconName} from './Icon';
import {Button, Chip, Field, Row, Section, SegmentRow, Sheet, Stepper, ToggleRow, Txt} from './kit';
import {UpdateBanner, UpdatesPage} from './Updates';

const PAGES: {id: string; title: string; subtitle: string; icon: IconName}[] = [
  {id: 'appearance', title: 'Appearance', subtitle: 'Theme, colours, icons, fonts, wallpaper', icon: 'palette'},
  {id: 'home', title: 'Home screen', subtitle: 'Grid, dock, clock, weather, widgets', icon: 'house'},
  {id: 'drawer', title: 'App drawer', subtitle: 'Columns, sorting, categories, hidden apps', icon: 'grid-3x3'},
  {id: 'gestures', title: 'Gestures', subtitle: 'Double-tap, swipes', icon: 'pointer'},
  {id: 'search', title: 'Search', subtitle: 'Contacts, web engine, shortcuts', icon: 'search'},
  {id: 'badges', title: 'Notifications', subtitle: 'Badges on icons, replies from the app menu', icon: 'bell'},
  {id: 'claude', title: 'Claude bridge', subtitle: 'Let Claude arrange your launcher', icon: 'sparkles'},
  {id: 'backup', title: 'Backup & restore', subtitle: 'Save your layout to a file', icon: 'hard-drive-download'},
  {id: 'updates', title: 'Updates', subtitle: 'Check for and install new builds', icon: 'circle-arrow-up'},
  {id: 'about', title: 'About', subtitle: 'Version, home app, setup', icon: 'info'},
];

const GRADIENTS: {name: string; colors: string[]; angle: number}[] = [
  {name: 'Aurora', colors: ['#0f2027', '#203a43', '#2c5364'], angle: 120},
  {name: 'Midnight', colors: ['#0f0c29', '#302b63', '#24243e'], angle: 150},
  {name: 'Sunset', colors: ['#ff5f6d', '#ffc371'], angle: 135},
  {name: 'Ocean', colors: ['#2193b0', '#6dd5ed'], angle: 160},
  {name: 'Grape', colors: ['#41295a', '#2f0743'], angle: 135},
  {name: 'Mint', colors: ['#00b09b', '#96c93d'], angle: 140},
  {name: 'Peach', colors: ['#ee9ca7', '#ffdde1'], angle: 135},
  {name: 'Forest', colors: ['#134e5e', '#71b280'], angle: 145},
  {name: 'Ember', colors: ['#200122', '#6f0000'], angle: 135},
  {name: 'Graphite', colors: ['#232526', '#414345'], angle: 150},
];

function randomToken() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 20; i++) {
    s += chars[Math.floor(Math.random() * chars.length)];
  }
  return s;
}

export function SettingsScreen({page: initial}: {page?: string}) {
  const [page, setPage] = useState(initial ?? 'main');
  const meta = PAGES.find(p => p.id === page);
  return (
    <Sheet title={meta ? meta.title : 'Settings'} full onBack={page !== 'main' && !initial ? () => setPage('main') : undefined}>
      {page === 'main' ? <Main go={setPage} /> : null}
      {page === 'appearance' ? <Appearance /> : null}
      {page === 'home' ? <Home /> : null}
      {page === 'drawer' ? <DrawerPage /> : null}
      {page === 'gestures' ? <Gestures /> : null}
      {page === 'search' ? <Search /> : null}
      {page === 'badges' ? <Badges /> : null}
      {page === 'claude' ? <Claude /> : null}
      {page === 'backup' ? <Backup /> : null}
      {page === 'updates' ? <UpdatesPage /> : null}
      {page === 'about' ? <About /> : null}
    </Sheet>
  );
}

function Main({go}: {go: (p: string) => void}) {
  const t = useTheme();
  const system = runtime.use(s => s.system);
  return (
    <>
      {!system.defaultLauncher ? (
        <View style={[styles.banner, {backgroundColor: t.chipActive}]}>
          <Txt weight="strong">Lancher is not your home app yet</Txt>
          <Txt dim size={13.5} style={styles.mtSmall}>
            Set it as the default so the Home button opens it.
          </Txt>
          <Button title="Set as home app" onPress={() => native.openSystem('homeSettings')} style={styles.mt} />
          <Button
            kind="ghost"
            title="Open Android's Home app settings"
            onPress={() => native.openSystem('homeSettingsPage')}
            style={styles.mtSmall}
          />
        </View>
      ) : null}
      <UpdateBanner onPress={() => go('updates')} />
      <Section>
        {PAGES.map(p => (
          <Row
            key={p.id}
            left={
              <View style={[styles.glyph, {backgroundColor: t.chipActive}]}>
                <Icon name={p.icon} size={19} />
              </View>
            }
            title={p.title}
            subtitle={p.subtitle}
            onPress={() => go(p.id)}
          />
        ))}
      </Section>
    </>
  );
}

function useSettings(): S {
  return launcher.use(s => s.settings);
}

function Appearance() {
  const st = useSettings();
  const system = runtime.use(s => s.system);
  const [packs, setPacks] = useState<IconPackInfo[] | null>(null);
  useEffect(() => {
    native.getIconPacks().then(setPacks).catch(() => setPacks([]));
  }, []);
  const shapes: {label: string; value: IconShape}[] = [
    {label: 'System', value: 'system'},
    {label: 'Squircle', value: 'squircle'},
    {label: 'Circle', value: 'circle'},
    {label: 'Rounded', value: 'rounded'},
    {label: 'Square', value: 'square'},
    {label: 'Teardrop', value: 'teardrop'},
  ];
  const fonts: {label: string; value: FontChoice}[] = [
    {label: 'System', value: 'system'},
    {label: 'Light', value: 'light'},
    {label: 'Thin', value: 'thin'},
    {label: 'Medium', value: 'medium'},
    {label: 'Condensed', value: 'condensed'},
    {label: 'Serif', value: 'serif'},
    {label: 'Mono', value: 'mono'},
    {label: 'Casual', value: 'casual'},
  ];
  const packName = st.iconPack ? packs?.find(p => p.pkg === st.iconPack)?.label ?? st.iconPack : 'None (original icons)';
  return (
    <>
      <Section title="Theme">
        <SegmentRow
          title="Mode"
          options={[
            {label: 'Auto', value: 'system'},
            {label: 'Light', value: 'light'},
            {label: 'Dark', value: 'dark'},
            {label: 'AMOLED', value: 'amoled'},
          ]}
          value={st.theme}
          onChange={v => updateSettings({theme: v})}
        />
        <ToggleRow
          title="Colours from wallpaper"
          subtitle="Material You accent that follows your wallpaper"
          value={st.accent === 'wallpaper'}
          onChange={v => updateSettings({accent: v ? 'wallpaper' : '#3b82f6'})}
        />
        {st.accent !== 'wallpaper' ? (
          <View style={styles.pad}>
            <ColorRow value={st.accent} onChange={c => updateSettings({accent: c})} />
          </View>
        ) : null}
        <ToggleRow title="Glass panels" subtitle="See-through menus, folders and drawer" value={st.glass} onChange={v => updateSettings({glass: v})} />
        <ToggleRow
          title="Blur wallpaper behind the drawer"
          subtitle={(system.sdk ?? 0) >= 31 ? 'Android 12 or newer' : 'Needs Android 12 or newer'}
          value={st.blurWallpaper}
          onChange={v => updateSettings({blurWallpaper: v})}
        />
      </Section>
      <Section title="Icons">
        <View style={styles.pad}>
          <Txt dim size={13.5}>Shape</Txt>
          <View style={styles.chips}>
            {shapes.map(s => (
              <Chip key={s.value} label={s.label} active={st.iconShape === s.value} onPress={() => updateSettings({iconShape: s.value})} style={styles.chipGap} />
            ))}
          </View>
        </View>
        <Row
          title="Icon pack"
          subtitle={packName}
          onPress={() =>
            openOverlay({
              type: 'choice',
              title: 'Icon pack',
              options: [
                {label: 'None (original icons)', value: '', hint: !st.iconPack ? '✓' : ''},
                ...(packs ?? []).map(p => ({label: p.label, value: p.pkg, hint: st.iconPack === p.pkg ? '✓' : ''})),
                {label: 'Get icon packs on the Play Store', value: '__store'},
              ],
              onPick: v => {
                if (v === '__store') {
                  native.openUrl('https://play.google.com/store/search?q=icon%20pack&c=apps');
                } else {
                  updateSettings({iconPack: v});
                  toast(v ? 'Applying icon pack…' : 'Back to original icons');
                }
              },
            })
          }
        />
        <Stepper title="Icon size" value={st.iconSize} min={40} max={72} step={2} onChange={v => updateSettings({iconSize: v})} />
        <ToggleRow title="App names under icons" value={st.showLabels} onChange={v => updateSettings({showLabels: v})} />
      </Section>
      <Section title="Font">
        <View style={[styles.pad, styles.chips]}>
          {fonts.map(f => (
            <Chip key={f.value} label={f.label} active={st.font === f.value} onPress={() => updateSettings({font: f.value})} style={styles.chipGap} />
          ))}
        </View>
      </Section>
      <Section title="Wallpaper">
        <Row title="Change wallpaper" subtitle="A photo fitted to your screen, or the phone's picker" onPress={chooseWallpaper} />
        <Row
          title="Gradient wallpaper"
          subtitle="Made by Lancher, sharp on any screen"
          onPress={() =>
            openOverlay({
              type: 'choice',
              title: 'Gradient wallpaper',
              options: GRADIENTS.map(g => ({label: g.name, value: g.name})),
              onPick: async name => {
                const g = GRADIENTS.find(x => x.name === name)!;
                toast('Setting wallpaper…');
                try {
                  await native.setWallpaperGradient(g.colors, g.angle, 'home');
                } catch {
                  toast('Could not set the wallpaper');
                }
              },
            })
          }
        />
      </Section>
    </>
  );
}

function ColorRow({value, onChange}: {value: string; onChange: (c: string) => void}) {
  return (
    <View style={styles.chips}>
      {PALETTE.slice(0, 20).map(c => (
        <Chip key={c} label="  " active={value === c} color={c} onPress={() => onChange(c)} style={[styles.colorChip, {backgroundColor: c}]} />
      ))}
    </View>
  );
}

function Home() {
  const st = useSettings();
  const calendarAllowed = runtime.use(x => x.system.calendar);
  const [city, setCity] = useState(st.weather.city);
  const findCity = async () => {
    if (!city.trim()) {
      return;
    }
    try {
      const res = await geocode(city.trim());
      if (!res.length) {
        toast('City not found');
        return;
      }
      openOverlay({
        type: 'choice',
        title: 'Which one?',
        options: res.map((r, i) => ({label: [r.name, r.admin1, r.country].filter(Boolean).join(', '), value: String(i)})),
        onPick: v => {
          const r = res[Number(v)];
          setCity(r.name);
          updateSettings({weather: {enabled: true, city: r.name, lat: r.latitude, lon: r.longitude}});
          setTimeout(() => refreshWeather(true), 100);
        },
      });
    } catch {
      toast('No internet connection');
    }
  };
  return (
    <>
      <Section title="Layout">
        <Stepper title="Columns" value={st.homeColumns} min={3} max={6} onChange={v => updateSettings({homeColumns: v})} />
        <Stepper title="Rows of apps" value={st.homeRows} min={0} max={6} onChange={v => updateSettings({homeRows: v})} />
        <Stepper title="Dock apps" value={st.dockCount} min={0} max={6} onChange={v => updateSettings({dockCount: v})} />
      </Section>
      <Section title="Clock">
        <View style={styles.pad}>
          <View style={styles.chips}>
            {CLOCK_STYLES.map(c => (
              <Chip key={c.value} label={c.label} active={st.clockStyle === c.value} onPress={() => updateSettings({clockStyle: c.value})} style={styles.chipGap} />
            ))}
          </View>
        </View>
        <ToggleRow title="24-hour time" value={st.clock24h} onChange={v => updateSettings({clock24h: v})} />
        <ToggleRow title="Show seconds" value={st.showSeconds} onChange={v => updateSettings({showSeconds: v})} />
        <ToggleRow title="Greeting" subtitle="Good morning, good evening…" value={st.showGreeting} onChange={v => updateSettings({showGreeting: v})} />
        <ToggleRow title="Battery" value={st.showBattery} onChange={v => updateSettings({showBattery: v})} />
        <ToggleRow title="Date" subtitle="Today's date. Tap it to open your calendar." value={st.showDate} onChange={v => updateSettings({showDate: v})} />
        <ToggleRow title="Alarms" subtitle="Your next alarm. Tap it to open your alarms." value={st.showAlarm} onChange={v => updateSettings({showAlarm: v})} />
        <ToggleRow
          title="Calendar reminders"
          subtitle="Your next reminder. Tap it to open the event."
          value={st.showCalendar}
          onChange={v => {
            updateSettings({showCalendar: v});
            if (v && !calendarAllowed) {
              allowCalendar();
            }
          }}
        />
        {st.showCalendar && !calendarAllowed ? (
          <Row title="Allow calendar access" subtitle="Needed to open the exact event" onPress={allowCalendar} />
        ) : null}
      </Section>
      <Section title="Weather">
        <ToggleRow title="Show weather" subtitle="Free forecast from Open-Meteo" value={st.weather.enabled} onChange={v => updateSettings({weather: {enabled: v}})} />
        <View style={styles.pad}>
          <View style={styles.cityRow}>
            <Field value={city} onChangeText={setCity} placeholder="Your city" style={styles.flex} onSubmitEditing={findCity} returnKeyType="search" />
            <Button title="Find" onPress={findCity} style={styles.findBtn} />
          </View>
          {st.weather.lat !== null ? (
            <Txt dim size={13} style={styles.mtSmall}>
              Using {st.weather.city}
            </Txt>
          ) : null}
        </View>
        <SegmentRow
          title="Units"
          options={[
            {label: '°C', value: 'c'},
            {label: '°F', value: 'f'},
          ]}
          value={st.weather.unit}
          onChange={v => updateSettings({weather: {unit: v}})}
        />
      </Section>
      <Section title="Widgets">
        <Row title="Manage widgets" onPress={() => openOverlay({type: 'widgets'})} />
      </Section>
    </>
  );
}

function DrawerPage() {
  const st = useSettings();
  return (
    <>
      <Section title="Layout">
        <Stepper title="Columns" value={st.drawerColumns} min={3} max={6} onChange={v => updateSettings({drawerColumns: v})} />
        <SegmentRow
          title="Sort apps"
          options={[
            {label: 'A to Z', value: 'az'},
            {label: 'Most used', value: 'usage'},
            {label: 'Newest', value: 'recent'},
          ]}
          value={st.drawerSort}
          onChange={v => updateSettings({drawerSort: v})}
        />
        <ToggleRow title="Suggested apps" subtitle="Learns which apps you open at this time of day" value={st.showSuggestions} onChange={v => updateSettings({showSuggestions: v})} />
      </Section>
      <Section title="Categories">
        <ToggleRow title="Smart sorting" subtitle="Put apps into categories automatically" value={st.smartCategories} onChange={v => updateSettings({smartCategories: v})} />
        <Row title="Manage categories" subtitle="Add, edit, delete, choose apps" onPress={() => openOverlay({type: 'categories'})} />
      </Section>
      <Section title="Hidden apps">
        <ToggleRow title="Lock hidden apps" subtitle="Fingerprint or screen lock to see them" value={st.hiddenLock} onChange={v => updateSettings({hiddenLock: v})} />
        <Row
          title="Show hidden apps"
          onPress={async () => {
            const ok = !st.hiddenLock || (await native.authenticate('Show hidden apps'));
            if (ok) {
              runtime.set({showHidden: true});
              closeOverlay();
              openDrawer();
            }
          }}
        />
      </Section>
    </>
  );
}

function Gestures() {
  const st = useSettings();
  const system = runtime.use(s => s.system);
  const apps = runtime.use(s => s.apps);
  const describe = (g: GestureAction) =>
    g.type === 'app' ? `Open ${apps.find(a => a.key === g.app)?.label ?? 'app'}` : GESTURE_LABELS[g.type];
  const pick = (which: keyof S['gestures'], title: string) =>
    openOverlay({
      type: 'choice',
      title,
      options: Object.entries(GESTURE_LABELS).map(([value, label]) => ({label, value, hint: st.gestures[which].type === value ? '✓' : ''})),
      onPick: v => {
        if (v === 'app') {
          openOverlay({
            type: 'appPicker',
            title: 'Which app?',
            onDone: keys => updateSettings({gestures: {[which]: {type: 'app', app: keys[0]}}}),
          });
        } else {
          updateSettings({gestures: {[which]: {type: v}}});
        }
      },
    });
  const {swipeLeft, swipeRight} = st.gestures;
  const panelSwipe = swipeLeft.type === 'panel' ? 'left' : swipeRight.type === 'panel' ? 'right' : 'off';
  const setPanelSwipe = (side: 'left' | 'right' | 'off') => {
    if (side === 'off') {
      const off = (g: GestureAction): GestureAction => (g.type === 'panel' ? {type: 'none'} : g);
      updateSettings({gestures: {swipeLeft: off(swipeLeft), swipeRight: off(swipeRight)}});
      return;
    }
    const [here, there] = side === 'left' ? [swipeLeft, swipeRight] : [swipeRight, swipeLeft];
    // Whatever was on this swipe moves to the other one, if that one is free.
    const other: GestureAction =
      there.type === 'panel' || there.type === 'none' ? (here.type === 'panel' ? {type: 'none'} : here) : there;
    updateSettings({
      gestures:
        side === 'left'
          ? {swipeLeft: {type: 'panel'}, swipeRight: other}
          : {swipeRight: {type: 'panel'}, swipeLeft: other},
    });
  };
  return (
    <>
      {!system.accessibility ? (
        <Section>
          <Row
            title="Turn on “Lancher gestures”"
            subtitle="Needed to lock the screen, open quick settings and recent apps. Lancher does not read your screen."
            onPress={() => native.openSystem('accessibility')}
          />
        </Section>
      ) : null}
      <Section title="Widget panel">
        <SegmentRow
          title="Open it with"
          subtitle="A full screen of widgets, pulled in from the side"
          options={[
            {label: 'Swipe left', value: 'left'},
            {label: 'Swipe right', value: 'right'},
            {label: 'No swipe', value: 'off'},
          ]}
          value={panelSwipe}
          onChange={setPanelSwipe}
        />
      </Section>
      <Section title="On the home screen">
        <Row title="Double-tap" subtitle={describe(st.gestures.doubleTap)} onPress={() => pick('doubleTap', 'Double-tap')} />
        <Row title="Swipe down" subtitle={describe(st.gestures.swipeDown)} onPress={() => pick('swipeDown', 'Swipe down')} />
        <Row title="Swipe left" subtitle={describe(st.gestures.swipeLeft)} onPress={() => pick('swipeLeft', 'Swipe left')} />
        <Row title="Swipe right" subtitle={describe(st.gestures.swipeRight)} onPress={() => pick('swipeRight', 'Swipe right')} />
        <Row title="Swipe up" subtitle="Open app drawer (always)" />
        <Row title="Long-press empty space" subtitle="Home screen menu (always)" />
      </Section>
    </>
  );
}

function Search() {
  const st = useSettings();
  return (
    <>
      <Section title="Contacts">
        <ToggleRow
          title="Search contacts"
          subtitle="Call, text or WhatsApp from search"
          value={st.searchContacts}
          onChange={async v => {
            if (v) {
              const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
              if (r !== 'granted') {
                toast('Contacts permission was not given');
                return;
              }
            }
            updateSettings({searchContacts: v});
            refreshSystem();
          }}
        />
      </Section>
      <Section title="Web">
        <SegmentRow
          title="Search engine"
          options={[
            {label: 'Google', value: 'google'},
            {label: 'DuckDuckGo', value: 'duckduckgo'},
            {label: 'Bing', value: 'bing'},
            {label: 'Brave', value: 'brave'},
          ]}
          value={st.webEngine}
          onChange={v => updateSettings({webEngine: v})}
        />
      </Section>
      <Section title="Quick shortcuts (type in search)">
        <View style={styles.pad}>
          {SHORTCUT_HELP.map(l => (
            <Txt key={l} dim size={14} style={styles.mono}>
              {l}
            </Txt>
          ))}
          <Txt dim size={14} style={styles.mtSmall}>
            Maths works too: 12*7, 15% of 80, sqrt(81)
          </Txt>
          <Txt dim size={14} style={styles.mtSmall}>
            Colours and categories: “red”, “shopping”, “blue social”
          </Txt>
        </View>
      </Section>
    </>
  );
}

function Badges() {
  const st = useSettings();
  const system = runtime.use(s => s.system);
  return (
    <>
      <Section>
        <SegmentRow
          title="Badges on icons"
          options={[
            {label: 'Off', value: 'off'},
            {label: 'Dot', value: 'dot'},
            {label: 'Count', value: 'count'},
          ]}
          value={st.badges}
          onChange={v => updateSettings({badges: v})}
        />
        <ToggleRow
          title="Notifications in the app menu"
          subtitle="Long-press an app to see its notifications, grouped by chat, and reply from there"
          value={st.menuNotifications}
          onChange={v => updateSettings({menuNotifications: v})}
        />
        <Row
          title={system.notificationAccess ? '✓ Notification access is on' : 'Give notification access'}
          subtitle="Lancher reads notifications only to show them on your phone; it does not keep or send them anywhere."
          onPress={() => native.openSystem('notificationAccess')}
        />
      </Section>
    </>
  );
}

function Claude() {
  const t = useTheme();
  const st = useSettings();
  const bridge = st.bridge;
  const example = `curl -s -H "X-Lancher-Token: ${bridge.token || 'TOKEN'}" --data-binary '{"cmd":"get_state"}' http://127.0.0.1:47615/cmd`;
  const setupMessage =
    'Lancher bridge for Claude.\n' +
    `Token: ${bridge.token}\n` +
    'Send commands from the phone shell like this (the answer is the JSON that comes back):\n' +
    example +
    '\nSend {"cmd":"help"} to list every command. ' +
    'Full guide: docs/CLAUDE_BRIDGE.md in the Lancher-js repo.';
  return (
    <>
      <Txt dim size={14}>
        Lets Claude read and change your launcher from your phone (through a connector that can run
        shell commands): build folders, sort categories, change the layout, theme and wallpaper.
        Commands only work with the secret token below, and only from this phone. Before Claude
        resets or replaces part of your layout, Lancher saves a copy it can restore.
      </Txt>
      <Section>
        <ToggleRow
          title="Allow Claude to control Lancher"
          value={bridge.enabled}
          onChange={v => updateSettings({bridge: {enabled: v, token: bridge.token || randomToken()}})}
        />
        {bridge.enabled ? (
          <>
            <Row title="Token" subtitle={bridge.token} />
            <Row title="New token" subtitle="The old one stops working" onPress={() => updateSettings({bridge: {token: randomToken()}})} />
            <Row
              title="Connect automatically"
              subtitle="Puts the address and token on your phone (Termux and Lancher's folder) so Claude can find them itself"
              onPress={async () => {
                const r = await native.writeBridgeFiles();
                if (r.error) {
                  toast(r.error);
                } else if (!r.running) {
                  toast("Lancher's local address couldn't start. Try again after pressing Home");
                } else if (r.termuxFilesRequested) {
                  toast('Done. Claude can connect by itself now');
                } else if (!r.termuxInstalled) {
                  toast("Termux isn't installed. The files are in Lancher's own folder");
                } else {
                  toast('Allow Termux commands for Lancher, then try again');
                }
              }}
            />
            <Row title="Share setup message" subtitle="Only needed if the automatic connection isn't set up" onPress={() => Share.share({message: setupMessage})} />
            <Row
              title="Allow images from your phone"
              subtitle="So Claude can set wallpapers and icons from your photos"
              onPress={async () => {
                const perm =
                  Number(Platform.Version) >= 33
                    ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES
                    : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;
                const r = await PermissionsAndroid.request(perm);
                toast(r === 'granted' ? 'Allowed' : 'Not allowed');
              }}
            />
          </>
        ) : null}
      </Section>
      {bridge.enabled ? (
        <Section title="Example">
          <View style={styles.pad}>
            <Txt size={12.5} selectable style={[styles.mono, {color: t.textDim}]}>
              {example}
            </Txt>
          </View>
        </Section>
      ) : null}
    </>
  );
}

function Backup() {
  const exportNow = async () => {
    const s = launcher.get();
    const data = {
      app: 'lancher',
      exportedAt: new Date().toISOString(),
      state: {...s, settings: {...s.settings, bridge: {enabled: false, token: ''}}},
    };
    const d = new Date();
    const name = `lancher-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}.json`;
    try {
      if (Number(Platform.Version) < 29) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
      }
      const where = await native.exportBackup(name, JSON.stringify(data, null, 1));
      toast(`Saved to ${where}`);
    } catch {
      toast('Could not save the backup');
    }
  };
  const importNow = async () => {
    try {
      const text = await native.importBackup();
      if (!text) {
        return;
      }
      const parsed = JSON.parse(text);
      const incoming = parsed?.state ?? parsed;
      if (!incoming || typeof incoming !== 'object' || !('settings' in incoming)) {
        toast('That file is not a Lancher backup');
        return;
      }
      openOverlay({
        type: 'choice',
        title: 'Replace your current layout with this backup?',
        options: [
          {label: 'Yes, restore it', value: 'yes'},
          {label: 'Cancel', value: 'no'},
        ],
        onPick: v => {
          if (v !== 'yes') {
            return;
          }
          const cur = launcher.get();
          const next = normalizeState(deepMerge(createDefaultState(), incoming));
          next.settings.bridge = cur.settings.bridge;
          launcher.replace(next);
          toast('Layout restored');
        },
      });
    } catch {
      toast('Could not read that file');
    }
  };
  return (
    <>
      <Txt dim size={14}>
        A backup holds your home screen, dock, folders, categories, hidden and renamed apps, custom
        icons, widgets list and all settings. It is saved in Download/Lancher.
      </Txt>
      <Section>
        <Row title="Back up now" onPress={exportNow} />
        <Row title="Restore from a file" onPress={importNow} />
      </Section>
    </>
  );
}

function About() {
  const system = runtime.use(s => s.system);
  const build = runtime.use(s => s.build);
  return (
    <>
      <Section>
        <Row
          title="Lancher"
          subtitle={`Version ${build.versionName} · build ${build.versionCode}${build.sha ? ` · ${build.sha}` : ''}`}
          onPress={() => openOverlay({type: 'settings', page: 'updates'})}
        />
        <Row
          title={system.defaultLauncher ? '✓ Default home app' : 'Set as default home app'}
          subtitle={system.defaultLauncher ? 'The Home button opens Lancher' : 'So the Home button opens Lancher'}
          onPress={() => native.openSystem('homeSettings')}
        />
        <Row
          title="Home app settings"
          subtitle="Android's page for choosing the home app, if the prompt does not appear"
          onPress={() => native.openSystem('homeSettingsPage')}
        />
        <Row title="Lancher app info & permissions" onPress={() => native.openSystem('lancherInfo')} />
        <Row title="Show the welcome tips again" onPress={() => openOverlay({type: 'welcome'})} />
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  pad: {padding: 14},
  mt: {marginTop: 12},
  mtSmall: {marginTop: 6},
  banner: {borderRadius: 20, padding: 16, marginTop: 8},
  glyph: {width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 8},
  chipGap: {marginBottom: 8},
  colorChip: {width: 34, height: 34, borderRadius: 17, paddingHorizontal: 0, marginBottom: 8, borderWidth: 3},
  cityRow: {flexDirection: 'row', gap: 8},
  findBtn: {paddingHorizontal: 18},
  mono: {fontFamily: 'monospace'},
});
