import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  FlatList,
  Image,
  Keyboard,
  PanResponder,
  PermissionsAndroid,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import PullView from '../../specs/LancherPullViewNativeComponent';
import {useCategoryMap} from '../bootstrap';
import {native} from '../native';
import {closeDrawer, drawerProgress, launch} from '../store/actions';
import {launcher, openOverlay, runtime, toast, updateSettings} from '../store/store';
import {useTheme} from '../theme';
import type {AppInfo, ColorFamily, Contact} from '../types';
import {calculate} from '../utils/calc';
import {COLOR_FAMILIES, rgba} from '../utils/colors';
import {searchApps, searchSettings, suggestApps, webActions} from '../utils/search';
import {AppIcon} from './AppIcon';
import {Chip, Txt} from './kit';

function chunk<T>(arr: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) {
    out.push(arr.slice(i, i + n));
  }
  return out;
}

const firstLetter = (s: string) => {
  const c = s.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
};

/** Rounded top of the drawer: seen while it moves, tucked above the screen once it is open. */
const LID = 32;

export function Drawer() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {width, height} = useWindowDimensions();
  const open = runtime.use(s => s.drawerOpen);
  const apps = runtime.use(s => s.apps);
  const showHidden = runtime.use(s => s.showHidden);
  const searchFocus = runtime.use(s => s.searchFocus);
  const homeEpoch = runtime.use(s => s.homeEpoch);
  const settings = launcher.use(s => s.settings);
  const hidden = launcher.use(s => s.hidden);
  const categories = launcher.use(s => s.categories);
  const renames = launcher.use(s => s.renames);
  const usage = launcher.use(s => s.usage);
  const catMap = useCategoryMap();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [color, setColor] = useState<ColorFamily | null>(null);
  const [colorMode, setColorMode] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const listRef = useRef<FlatList<AppInfo[]>>(null);

  const cols = settings.drawerColumns;
  const iconSize = Math.round(settings.iconSize * (cols >= 5 ? 0.86 : 0.95));
  const cellW = (width - 20 - (settings.drawerSort === 'az' ? 18 : 0)) / cols;
  const rowH = iconSize + (settings.showLabels ? 44 : 22);

  useEffect(() => {
    if (searchFocus > 0) {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [searchFocus]);

  useEffect(() => {
    setQuery('');
    setCategory(null);
    setColor(null);
    setColorMode(false);
    listRef.current?.scrollToOffset({offset: 0, animated: false});
  }, [homeEpoch]);

  useEffect(() => {
    if (!open) {
      Keyboard.dismiss();
    }
  }, [open]);

  // Contacts search (debounced).
  useEffect(() => {
    if (!settings.searchContacts || query.trim().length < 2) {
      setContacts([]);
      return;
    }
    const timer = setTimeout(() => {
      native.searchContacts(query.trim()).then(setContacts).catch(() => setContacts([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [query, settings.searchContacts]);

  const visible = useMemo(() => {
    const hiddenSet = new Set(hidden);
    return apps.filter(a => (showHidden ? hiddenSet.has(a.key) : !hiddenSet.has(a.key)));
  }, [apps, hidden, showHidden]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const a of visible) {
      for (const id of catMap[a.key] ?? []) {
        c[id] = (c[id] ?? 0) + 1;
      }
    }
    return c;
  }, [visible, catMap]);

  const listed = useMemo(() => {
    let list = visible;
    if (category) {
      list = list.filter(a => catMap[a.key]?.includes(category));
    }
    if (color) {
      list = list.filter(a => a.colors.includes(color));
      // Apps that are mostly this colour first.
      list = [...list].sort((a, b) => (a.colors[0] === color ? 0 : 1) - (b.colors[0] === color ? 0 : 1));
      return list;
    }
    const name = (a: AppInfo) => renames[a.key] ?? a.label;
    if (settings.drawerSort === 'usage') {
      return [...list].sort((a, b) => (usage[b.key]?.count ?? 0) - (usage[a.key]?.count ?? 0) || name(a).localeCompare(name(b)));
    }
    if (settings.drawerSort === 'recent') {
      return [...list].sort((a, b) => b.installed - a.installed);
    }
    return [...list].sort((a, b) => name(a).localeCompare(name(b), undefined, {sensitivity: 'base'}));
  }, [visible, category, color, catMap, settings.drawerSort, renames, usage]);

  const rows = useMemo(() => chunk(listed, cols), [listed, cols]);

  const suggestions = useMemo(
    () => (settings.showSuggestions && !showHidden ? suggestApps(visible, usage, cols) : []),
    [settings.showSuggestions, showHidden, visible, usage, cols],
  );

  const searching = query.trim().length > 0;
  const results = useMemo(
    () =>
      searching
        ? searchApps(visible, query, {categoryMap: catMap, categories, renames, usage}).slice(0, cols * 3)
        : [],
    [searching, visible, query, catMap, categories, renames, usage, cols],
  );
  const calc = searching ? calculate(query) : null;
  const settingHits = searching ? searchSettings(query) : [];
  const web = searching ? webActions(query, settings.webEngine) : [];

  const letters = useMemo(() => {
    if (settings.drawerSort !== 'az' || category || color || searching) {
      return [] as {letter: string; row: number}[];
    }
    const out: {letter: string; row: number}[] = [];
    listed.forEach((a, i) => {
      const l = firstLetter(renames[a.key] ?? a.label);
      if (!out.length || out[out.length - 1].letter !== l) {
        out.push({letter: l, row: Math.floor(i / cols)});
      }
    });
    return out;
  }, [listed, settings.drawerSort, category, color, searching, renames, cols]);

  // ------------------------------------------------------ swipe down to close
  // PullView (native) takes a downward swipe when nothing under the finger can scroll up: the
  // list at its top, the search bar, the chips. A short pull is enough, the drawer glides shut.
  const pullClose = () => {
    if (runtime.get().drawerOpen) {
      closeDrawer();
    }
  };
  const onPull = (dy: number) => {
    if (dy > 28) {
      pullClose();
    }
  };
  const onPullEnd = (dy: number, vy: number) => {
    // A quick flick that was over before it travelled far.
    if (dy > 6 && vy > 0.3) {
      pullClose();
    }
  };

  const submit = () => {
    if (results[0]) {
      launch(results[0].key);
    } else if (web[0]) {
      native.openUrl(web[0].url);
    }
  };

  const openMenu = () => {
    openOverlay({
      type: 'choice',
      title: 'App drawer',
      options: [
        {label: 'Sort: A to Z', value: 'sort:az', hint: settings.drawerSort === 'az' ? '✓' : ''},
        {label: 'Sort: most used', value: 'sort:usage', hint: settings.drawerSort === 'usage' ? '✓' : ''},
        {label: 'Sort: recently installed', value: 'sort:recent', hint: settings.drawerSort === 'recent' ? '✓' : ''},
        {label: showHidden ? 'Back to all apps' : 'Hidden apps', value: 'hidden'},
        {label: 'Manage categories', value: 'categories'},
        {label: 'Lancher settings', value: 'settings'},
      ],
      onPick: async v => {
        if (v.startsWith('sort:')) {
          updateSettings({drawerSort: v.slice(5)});
        } else if (v === 'hidden') {
          if (showHidden) {
            runtime.set({showHidden: false});
            return;
          }
          if (!hidden.length) {
            toast('No hidden apps. Long-press an app and choose Hide.');
            return;
          }
          const ok = !settings.hiddenLock || (await native.authenticate('Show hidden apps'));
          if (ok) {
            runtime.set({showHidden: true});
          }
        } else if (v === 'categories') {
          openOverlay({type: 'categories'});
        } else if (v === 'settings') {
          openOverlay({type: 'settings'});
        }
      },
    });
  };

  const renderIcon = (a: AppInfo, w = cellW) => (
    <AppIcon
      key={a.key}
      app={a}
      size={iconSize}
      width={w}
      showLabel={settings.showLabels}
      onPress={() => launch(a.key)}
      onLongPress={() => {
        native.haptic('long');
        openOverlay({type: 'appMenu', key: a.key, area: searching ? 'search' : 'drawer'});
      }}
    />
  );

  const drawerStyle = {
    // Rises and grows into place while the home screen fades out ahead of it.
    transform: [
      {translateY: drawerProgress.interpolate({inputRange: [0, 1], outputRange: [height * 0.4, 0]})},
      {scale: drawerProgress.interpolate({inputRange: [0, 1], outputRange: [0.94, 1]})},
    ],
    opacity: drawerProgress.interpolate({inputRange: [0, 0.08, 0.7, 1], outputRange: [0, 0, 1, 1]}),
  };

  const visibleCats = categories.filter(c => (counts[c.id] ?? 0) > 0 || c.id === category);

  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, styles.drawer, {backgroundColor: t.drawerBg, paddingTop: insets.top + 8 + LID}, drawerStyle]}>
      <PullView
        style={styles.pull}
        pullEnabled={open}
        ignoreRight={letters.length > 1 ? 30 : 0}
        onPull={e => onPull(e.nativeEvent.dy)}
        onPullEnd={e => onPullEnd(e.nativeEvent.dy, e.nativeEvent.vy)}>
        {/* Search bar */}
        <View style={styles.searchRow}>
          <View style={[styles.search, {backgroundColor: t.field, borderColor: t.panelBorder}]}>
            <Txt size={17} faint style={styles.searchIcon}>
              ⌕
            </Txt>
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              placeholder={showHidden ? 'Hidden apps' : 'Search apps, contacts, web, maths…'}
              placeholderTextColor={t.textFaint}
              selectionColor={t.accent}
              cursorColor={t.accent}
              style={[styles.searchInput, {color: t.text, fontFamily: t.font}]}
              returnKeyType="go"
              onSubmitEditing={submit}
              autoCorrect={false}
              autoCapitalize="none"
            />
            {query ? (
              <Pressable hitSlop={10} onPress={() => setQuery('')}>
                <Txt dim size={16}>
                  ✕
                </Txt>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => {
              native.haptic('tick');
              setColorMode(m => !m);
              if (colorMode) {
                setColor(null);
              }
            }}
            style={[styles.roundBtn, {backgroundColor: colorMode ? t.chipActive : t.field}]}>
            <View style={styles.rainbow}>
              {['#ef4444', '#facc15', '#22c55e', '#3b82f6'].map(c => (
                <View key={c} style={[styles.rainbowDot, {backgroundColor: c}]} />
              ))}
            </View>
          </Pressable>
          <Pressable onPress={openMenu} style={[styles.roundBtn, {backgroundColor: t.field}]}>
            <Txt size={20}>⋮</Txt>
          </Pressable>
        </View>

        {/* Colour filter */}
        {colorMode && !searching ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow} contentContainerStyle={styles.filterContent}>
            {COLOR_FAMILIES.map(c => {
              const active = color === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    native.haptic('tick');
                    setColor(active ? null : c.id);
                  }}
                  style={[styles.colorWrap, active && {borderColor: t.text}]}>
                  <View style={[styles.colorDot, {backgroundColor: c.swatch, borderColor: t.panelBorder}]} />
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Categories */}
        {!searching && !showHidden ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow} contentContainerStyle={styles.filterContent} keyboardShouldPersistTaps="handled">
            <Chip label="All" active={!category} onPress={() => setCategory(null)} />
            {visibleCats.map(c => (
              <Chip
                key={c.id}
                label={`${c.emoji} ${c.name}  ${counts[c.id] ?? 0}`}
                active={category === c.id}
                color={c.color}
                onPress={() => {
                  native.haptic('tick');
                  setCategory(category === c.id ? null : c.id);
                }}
                onLongPress={() => openOverlay({type: 'categoryEdit', id: c.id})}
              />
            ))}
            <Chip label="＋ Edit" onPress={() => openOverlay({type: 'categories'})} />
          </ScrollView>
        ) : null}

        {showHidden ? (
          <View style={styles.hiddenBar}>
            <Txt dim>Hidden apps · long-press to unhide</Txt>
            <Pressable onPress={() => runtime.set({showHidden: false})}>
              <Txt color={t.accent}>Done</Txt>
            </Pressable>
          </View>
        ) : null}

        {searching ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.results}>
            {calc ? (
              <Pressable
                onPress={() => {
                  toast(`= ${calc}`);
                }}
                style={[styles.calc, {backgroundColor: t.chipActive}]}>
                <Txt dim size={14}>
                  {query.trim()}
                </Txt>
                <Txt size={30} weight="strong" selectable>
                  = {calc}
                </Txt>
              </Pressable>
            ) : null}
            {results.length ? (
              <View style={styles.resultGrid}>{results.map(a => renderIcon(a))}</View>
            ) : null}
            {contacts.length ? (
              <View style={styles.block}>
                <Txt size={13} color={t.accent} weight="strong" style={styles.blockTitle}>
                  CONTACTS
                </Txt>
                {contacts.map(c => (
                  <View key={c.id} style={[styles.contact, {borderColor: t.divider}]}>
                    {c.photo ? (
                      <Image source={{uri: c.photo}} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, {backgroundColor: rgba(t.accent, 0.3)}]}>
                        <Txt weight="strong">{c.name.charAt(0)}</Txt>
                      </View>
                    )}
                    <View style={styles.flex}>
                      <Txt>{c.name}</Txt>
                      <Txt dim size={13}>
                        {c.number}
                      </Txt>
                    </View>
                    <Pressable hitSlop={6} onPress={() => native.openUrl(`tel:${c.number}`)} style={[styles.contactBtn, {backgroundColor: t.field}]}>
                      <Txt>📞</Txt>
                    </Pressable>
                    <Pressable hitSlop={6} onPress={() => native.openUrl(`smsto:${c.number}`)} style={[styles.contactBtn, {backgroundColor: t.field}]}>
                      <Txt>💬</Txt>
                    </Pressable>
                    <Pressable
                      hitSlop={6}
                      onPress={() => native.openUrl(`https://wa.me/${c.number.replace(/[^0-9]/g, '')}`)}
                      style={[styles.contactBtn, {backgroundColor: t.field}]}>
                      <Txt>🟢</Txt>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            {settingHits.length ? (
              <View style={styles.block}>
                <Txt size={13} color={t.accent} weight="strong" style={styles.blockTitle}>
                  SETTINGS
                </Txt>
                {settingHits.map(s => (
                  <Pressable key={s.kind} onPress={() => native.openSystem(s.kind)} style={[styles.webRow, {backgroundColor: t.chip}]}>
                    <Txt>⚙  {s.label}</Txt>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.block}>
              {web.map(w => (
                <Pressable key={w.url} onPress={() => native.openUrl(w.url)} style={[styles.webRow, {backgroundColor: t.chip}]}>
                  <Txt numberOfLines={1}>🌐  {w.label}</Txt>
                </Pressable>
              ))}
            </View>
            {settings.searchContacts === false && query.trim().length >= 2 && !results.length ? (
              <Pressable
                onPress={async () => {
                  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
                  if (r === 'granted') {
                    updateSettings({searchContacts: true});
                  }
                }}>
                <Txt faint size={13} style={styles.tip}>
                  Tip: tap here to also search your contacts.
                </Txt>
              </Pressable>
            ) : null}
          </ScrollView>
        ) : (
          <View style={styles.flex}>
            {suggestions.length && !category && !color ? (
              <View style={styles.suggest}>
                <Txt size={13} faint style={styles.suggestTitle}>
                  Suggested for now
                </Txt>
                <View style={styles.resultGrid}>{suggestions.map(a => renderIcon(a))}</View>
                <View style={[styles.divider, {backgroundColor: t.divider}]} />
              </View>
            ) : null}
            {!listed.length ? (
              <Txt dim style={styles.empty}>
                {color ? 'No apps in that colour here.' : category ? 'No apps in this category yet. Long-press an app > Categories to add one.' : 'Loading apps…'}
              </Txt>
            ) : null}
            <View style={styles.listWrap}>
              <FlatList
                ref={listRef}
                data={rows}
                keyExtractor={(r, i) => (r[0]?.key ?? '') + i}
                renderItem={({item}) => <View style={styles.gridRow}>{item.map(a => renderIcon(a))}</View>}
                getItemLayout={(_d, index) => ({length: rowH, offset: rowH * index, index})}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{paddingBottom: insets.bottom + 24}}
                showsVerticalScrollIndicator={false}
                initialNumToRender={8}
                windowSize={7}
              />
              {letters.length > 1 ? <LetterBar letters={letters} onPick={row => listRef.current?.scrollToIndex({index: row, animated: false})} /> : null}
            </View>
          </View>
        )}
      </PullView>
    </Animated.View>
  );
}

function LetterBar({letters, onPick}: {letters: {letter: string; row: number}[]; onPick: (row: number) => void}) {
  const t = useTheme();
  const [active, setActive] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  const layout = useRef({y: 0, h: 1});
  const viewRef = useRef<React.ComponentRef<typeof View>>(null);
  const live = useRef(letters);
  live.current = letters;
  const pick = (pageY: number) => {
    const L = live.current;
    const rel = (pageY - layout.current.y) / layout.current.h;
    const i = Math.max(0, Math.min(L.length - 1, Math.floor(rel * L.length)));
    const item = L[i];
    if (activeRef.current !== item.letter) {
      activeRef.current = item.letter;
      native.haptic('tick');
      onPick(item.row);
      setActive(item.letter);
    }
  };
  const clear = () => {
    activeRef.current = null;
    setActive(null);
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: e => {
          viewRef.current?.measureInWindow((_x, y, _w, h) => {
            layout.current = {y, h: Math.max(1, h)};
            pick(e.nativeEvent.pageY);
          });
        },
        onPanResponderMove: e => pick(e.nativeEvent.pageY),
        onPanResponderRelease: clear,
        onPanResponderTerminate: clear,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  return (
    <>
      <View ref={viewRef} style={styles.letters} {...pan.panHandlers} collapsable={false}>
        {letters.map(l => (
          <Txt key={l.letter} size={11} color={active === l.letter ? t.accent : t.textDim} style={styles.letter}>
            {l.letter}
          </Txt>
        ))}
      </View>
      {active ? (
        <View pointerEvents="none" style={[styles.letterBubble, {backgroundColor: t.accent}]}>
          <Txt size={34} weight="strong" color={t.onAccent}>
            {active}
          </Txt>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  drawer: {top: -LID, borderTopLeftRadius: LID, borderTopRightRadius: LID},
  pull: {flex: 1},
  flex: {flex: 1},
  searchRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, marginBottom: 6},
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 26,
    paddingHorizontal: 16,
    height: 50,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchIcon: {marginRight: 8, marginTop: -2},
  searchInput: {flex: 1, fontSize: 16.5, paddingVertical: 0},
  roundBtn: {width: 46, height: 46, borderRadius: 23, marginLeft: 8, alignItems: 'center', justifyContent: 'center'},
  rainbow: {flexDirection: 'row', flexWrap: 'wrap', width: 18, height: 18},
  rainbowDot: {width: 8, height: 8, borderRadius: 4, margin: 0.5},
  filterRow: {flexGrow: 0, marginTop: 6},
  filterContent: {paddingHorizontal: 12, alignItems: 'center'},
  colorWrap: {borderWidth: 2, borderColor: 'transparent', borderRadius: 22, padding: 3, marginRight: 4},
  colorDot: {width: 30, height: 30, borderRadius: 15, borderWidth: 1},
  hiddenBar: {flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 22, paddingVertical: 10},
  suggest: {marginTop: 10},
  suggestTitle: {marginLeft: 20, marginBottom: 2},
  divider: {height: StyleSheet.hairlineWidth, marginHorizontal: 20, marginTop: 6},
  listWrap: {flex: 1, flexDirection: 'row', marginTop: 6},
  gridRow: {flexDirection: 'row', paddingHorizontal: 10},
  empty: {textAlign: 'center', marginTop: 40, paddingHorizontal: 30},
  results: {paddingHorizontal: 10, paddingBottom: 40, paddingTop: 6},
  resultGrid: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 10},
  calc: {borderRadius: 22, padding: 18, marginHorizontal: 8, marginBottom: 10},
  block: {marginTop: 10, paddingHorizontal: 8},
  blockTitle: {marginLeft: 6, marginBottom: 6, letterSpacing: 0.8},
  contact: {flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth},
  avatar: {width: 40, height: 40, borderRadius: 20, marginRight: 12, alignItems: 'center', justifyContent: 'center'},
  contactBtn: {width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginLeft: 6},
  webRow: {borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, marginBottom: 6},
  tip: {textAlign: 'center', marginTop: 16},
  letters: {width: 22, paddingVertical: 4, justifyContent: 'space-around', alignItems: 'center', marginRight: 4},
  letter: {paddingVertical: 0.5},
  letterBubble: {
    position: 'absolute',
    right: 46,
    top: '35%',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
