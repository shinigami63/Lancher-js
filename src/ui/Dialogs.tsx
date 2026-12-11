import React, {useMemo, useState} from 'react';
import {Image, Pressable, StyleSheet, View} from 'react-native';
import {native} from '../native';
import {chooseWallpaper, labelOf, setCustomIcon} from '../store/actions';
import {openPanel} from '../store/panel';
import {closeOverlay, launcher, openOverlay, Overlay, replaceOverlay, runtime, toast, updateSettings} from '../store/store';
import {useTheme} from '../theme';
import {PALETTE, readableOn} from '../utils/colors';
import {searchApps} from '../utils/search';
import {IconImage} from './AppIcon';
import {Icon, IconName} from './Icon';
import {Button, Field, Row, Section, Sheet, Swatches, Txt} from './kit';

export function Prompt({o}: {o: Extract<Overlay, {type: 'prompt'}>}) {
  const [text, setText] = useState(o.initial ?? '');
  const done = () => {
    closeOverlay();
    o.onSubmit(text.trim());
  };
  return (
    <Sheet title={o.title}>
      <Field value={text} onChangeText={setText} placeholder={o.placeholder} autoFocus onSubmitEditing={done} returnKeyType="done" />
      <View style={styles.buttons}>
        <Button kind="ghost" title="Cancel" onPress={closeOverlay} style={styles.flex} />
        <Button title="Save" onPress={done} style={styles.flex} />
      </View>
    </Sheet>
  );
}

export function Choice({o}: {o: Extract<Overlay, {type: 'choice'}>}) {
  const t = useTheme();
  const swatches = o.options.length > 4 && o.options.filter(x => x.value.startsWith('#')).length > 4;
  if (swatches) {
    return (
      <Sheet title={o.title}>
        {o.options
          .filter(x => !x.value.startsWith('#'))
          .map(x => (
            <Row key={x.value} title={x.label} onPress={() => {
              closeOverlay();
              o.onPick(x.value);
            }} />
          ))}
        <View style={styles.pad}>
          <Swatches
            colors={o.options.filter(x => x.value.startsWith('#')).map(x => x.value)}
            onChange={c => {
              closeOverlay();
              o.onPick(c);
            }}
            size={40}
          />
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet title={o.title}>
      <View style={[styles.card, {backgroundColor: t.chip}]}>
        {o.options.map(x => (
          <Row
            key={x.value}
            title={x.label}
            right={x.hint ? <Txt dim>{x.hint}</Txt> : undefined}
            onPress={() => {
              native.haptic('tap');
              closeOverlay();
              o.onPick(x.value);
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}

export function AppPicker({o}: {o: Extract<Overlay, {type: 'appPicker'}>}) {
  const t = useTheme();
  const apps = runtime.use(s => s.apps);
  const renames = launcher.use(s => s.renames);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>(o.selected ?? []);
  const list = useMemo(() => {
    if (!q.trim()) {
      return apps;
    }
    return searchApps(apps, q, {categoryMap: {}, categories: [], renames, usage: {}});
  }, [apps, q, renames]);
  const toggle = (k: string) => {
    native.haptic('tick');
    if (!o.multi) {
      closeOverlay();
      o.onDone([k]);
      return;
    }
    setSel(s => (s.includes(k) ? s.filter(x => x !== k) : [...s, k]));
  };
  return (
    <Sheet
      title={o.title}
      full
      right={
        o.multi ? (
          <Pressable
            hitSlop={10}
            onPress={() => {
              closeOverlay();
              o.onDone(sel);
            }}
            style={[styles.doneBtn, {backgroundColor: t.accent}]}>
            <Txt color={t.onAccent} weight="strong">
              Done {sel.length ? `(${sel.length})` : ''}
            </Txt>
          </Pressable>
        ) : undefined
      }>
      <Field value={q} onChangeText={setQ} placeholder="Search apps" />
      <View style={styles.listGap} />
      {list.map(a => {
        const on = sel.includes(a.key);
        return (
          <Pressable key={a.key} onPress={() => toggle(a.key)} style={[styles.pickRow, on && {backgroundColor: t.chipActive}]}>
            <Image source={{uri: a.icon}} style={styles.pickIcon} />
            <Txt style={styles.flex} numberOfLines={1}>
              {renames[a.key] ?? a.label}
            </Txt>
            {o.multi ? (
              <View style={[styles.check, {borderColor: on ? t.accent : t.textFaint, backgroundColor: on ? t.accent : 'transparent'}]}>
                {on ? <Txt color={t.onAccent} size={13}>✓</Txt> : null}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </Sheet>
  );
}

export function IconEditor({appKey}: {appKey: string}) {
  const t = useTheme();
  const app = runtime.use(s => s.apps.find(a => a.key === appKey));
  const custom = launcher.use(s => s.customIcons[appKey]);
  const shape = launcher.use(s => s.settings.iconShape);
  const [text, setText] = useState(custom?.type === 'text' ? custom.text : (labelOf(appKey) || '?').slice(0, 1).toUpperCase());
  const [bg, setBg] = useState(custom?.type === 'text' ? custom.bg : app?.color ?? '#3b82f6');
  if (!app) {
    return null;
  }
  const pick = async () => {
    const uri = await native.pickImage();
    if (!uri) {
      return;
    }
    try {
      const file = await native.processCustomIcon(uri, shape);
      setCustomIcon(appKey, {type: 'image', uri: file});
      closeOverlay();
    } catch {
      toast('Could not use that picture');
    }
  };
  return (
    <Sheet title={`Icon for ${labelOf(appKey)}`}>
      <View style={styles.iconPreview}>
        <IconImage app={app} size={72} custom={custom} />
        <Txt dim size={13} style={styles.previewHint}>
          Current
        </Txt>
      </View>
      <Section title="Picture">
        <Row title="Choose a picture" subtitle="Cropped to your icon shape" onPress={pick} />
      </Section>
      <Section title="Letter or emoji">
        <View style={styles.pad}>
          <View style={styles.textIconRow}>
            <View style={[styles.textIcon, {backgroundColor: bg}]}>
              <Txt size={28} color={readableOn(bg)} weight="strong">
                {text}
              </Txt>
            </View>
            <Field value={text} onChangeText={v => setText(v.slice(0, 3))} style={styles.flex} placeholder="A or 🛒" />
          </View>
          <Swatches colors={PALETTE} value={bg} onChange={setBg} size={30} />
          <Button
            title="Use this icon"
            style={styles.mt}
            onPress={() => {
              setCustomIcon(appKey, {type: 'text', text: text || '?', bg, fg: readableOn(bg)});
              closeOverlay();
            }}
          />
        </View>
      </Section>
      {custom ? (
        <View style={styles.mt}>
          <Button kind="ghost" title="Back to the original icon" onPress={() => {
            setCustomIcon(appKey, null);
            closeOverlay();
          }} />
        </View>
      ) : null}
      <Txt faint size={12.5} style={[styles.mt, {color: t.textFaint}]}>
        To change all icons at once, pick an icon pack in Settings › Appearance.
      </Txt>
    </Sheet>
  );
}

export function HomeMenu() {
  const t = useTheme();
  const items: {icon: IconName; label: string; onPress: () => void}[] = [
    {icon: 'image' as const, label: 'Wallpaper', onPress: () => {
      closeOverlay();
      chooseWallpaper();
    }},
    {icon: 'blocks' as const, label: 'Widgets', onPress: () => replaceOverlay({type: 'widgets'})},
    {icon: 'panel-right-open' as const, label: 'Widget panel', onPress: () => {
      closeOverlay();
      openPanel();
    }},
    {icon: 'palette' as const, label: 'Look', onPress: () => replaceOverlay({type: 'settings', page: 'appearance'})},
    {icon: 'layout-grid' as const, label: 'Home layout', onPress: () => replaceOverlay({type: 'settings', page: 'home'})},
    {icon: 'tags' as const, label: 'Categories', onPress: () => replaceOverlay({type: 'categories'})},
    {icon: 'pointer' as const, label: 'Gestures', onPress: () => replaceOverlay({type: 'settings', page: 'gestures'})},
    {icon: 'settings' as const, label: 'Settings', onPress: () => replaceOverlay({type: 'settings'})},
  ];
  return (
    <Sheet title="Home screen">
      <View style={styles.menuGrid}>
        {items.map(i => (
          <Pressable key={i.label} onPress={i.onPress} style={({pressed}) => [styles.menuItem, {backgroundColor: pressed ? t.chipActive : t.chip}]}>
            <View style={styles.menuGlyph}>
              <Icon name={i.icon} size={24} color={t.accent} />
            </View>
            <Txt size={12} dim numberOfLines={2} style={styles.menuLabel}>
              {i.label}
            </Txt>
          </Pressable>
        ))}
      </View>
      <Txt faint size={12.5} style={styles.mt}>
        Tip: long-press an app and drag it onto another app to make a folder.
      </Txt>
    </Sheet>
  );
}

export function Welcome() {
  const t = useTheme();
  const system = runtime.use(s => s.system);
  const finish = () => {
    updateSettings({onboarded: true});
    closeOverlay();
  };
  return (
    <Sheet title="Welcome to Lancher" onClose={finish}>
      <Txt dim style={styles.welcomeText}>
        Your own home screen. A few quick things to get started:
      </Txt>
      <Section>
        <Row
          title={system.defaultLauncher ? '✓ Lancher is your home app' : 'Make Lancher your home app'}
          subtitle={system.defaultLauncher ? undefined : 'So the Home button opens it'}
          onPress={system.defaultLauncher ? undefined : () => native.openSystem('homeSettings')}
        />
        <Row title="Pick your look" subtitle="Theme, icon shape, clock, fonts" onPress={() => openOverlay({type: 'settings', page: 'appearance'})} />
        <Row title="Turn on gestures" subtitle="Double-tap to lock, swipe down for notifications" onPress={() => native.openSystem('accessibility')} />
      </Section>
      <Section title="How it works">
        <View style={styles.pad}>
          <Txt dim size={14} style={styles.tipLine}>•  Swipe up for all apps, search and maths</Txt>
          <Txt dim size={14} style={styles.tipLine}>•  Swipe sideways for your widget screen</Txt>
          <Txt dim size={14} style={styles.tipLine}>•  Find apps by icon colour or category</Txt>
          <Txt dim size={14} style={styles.tipLine}>•  Long-press an app for options; drag it to move</Txt>
          <Txt dim size={14} style={styles.tipLine}>•  Drop an app on another to make a folder</Txt>
          <Txt dim size={14} style={styles.tipLine}>•  Long-press empty space for wallpaper and widgets</Txt>
        </View>
      </Section>
      <Button title="Start" onPress={finish} style={[styles.mt, {backgroundColor: t.accent}]} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  buttons: {flexDirection: 'row', gap: 10, marginTop: 14},
  pad: {padding: 14},
  card: {borderRadius: 20, overflow: 'hidden', marginTop: 6},
  doneBtn: {paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16},
  listGap: {height: 10},
  pickRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, borderRadius: 14},
  pickIcon: {width: 38, height: 38, marginRight: 14},
  check: {width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  iconPreview: {alignItems: 'center', paddingVertical: 8},
  previewHint: {marginTop: 6},
  textIconRow: {flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14},
  textIcon: {width: 58, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
  mt: {marginTop: 14},
  menuGrid: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  menuItem: {width: '22.8%', aspectRatio: 0.92, borderRadius: 20, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center'},
  menuGlyph: {height: 34, justifyContent: 'center'},
  menuLabel: {marginTop: 4, textAlign: 'center'},
  welcomeText: {marginBottom: 4},
  tipLine: {marginBottom: 8},
});
