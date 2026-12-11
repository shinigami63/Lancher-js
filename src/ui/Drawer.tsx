import React, {memo, useEffect, useMemo, useRef, useState} from 'react';
import {
  Animated,
  Image,
  Keyboard,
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
import {lettersOf} from '../utils/letters';
import {searchApps, searchSettings, suggestApps, webActions} from '../utils/search';
import {AppGrid, AzStrip} from './AppGrid';
import {AppIcon} from './AppIcon';
import {Icon} from './Icon';
import {Chip, Txt} from './kit';

/** Rounded top of the drawer: seen while it moves, tucked above the screen once it is open. */
const LID = 32;
/** Left and right margin of the app grid. */
const SIDE = 24;

/**
 * One app among the suggestions or the search results. Its props only change when the app or the
 * layout does, so opening the drawer does not redraw it.
 */
const GridIcon = memo(function GridIcon({
  app,
  size,
  width,
  showLabel,
  area,
}: {
  app: AppInfo;
  size: number;
  width: number;
  showLabel: boolean;
  area: 'drawer' | 'search';
}) {
  return (
    <AppIcon
      app={app}
      size={size}
      width={width}
      showLabel={showLabel}
      onPress={() => launch(app.key)}
      onLongPress={() => {
        native.haptic('long');
        openOverlay({type: 'appMenu', key: app.key, area});
      }}
    />
  );
});

export function Drawer() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const {width, height, fontScale} = useWindowDimensions();
  const open = runtime.use(s => s.drawerOpen);
  const apps = runtime.use(s => s.apps);
  const showHidden = runtime.use(s => s.showHidden);
  const searchFocus = runtime.use(s => s.searchFocus);
  const homeEpoch = runtime.use(s => s.homeEpoch);
  const settings = launcher.use(s => s.settings);
  const sort = settings.drawerSort;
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
  // Going up by one sends the grid back to the top and to its usual order.
  const [resetToken, setResetToken] = useState(0);
  // The line the A–Z letters, and the apps of the chosen letter, are centred on: mid-way under the chips.
  const middle = (insets.top + 112 + height - insets.bottom) / 2;

  const cols = settings.drawerColumns;
  const iconSize = Math.round(settings.iconSize * (cols >= 5 ? 0.86 : 0.95));
  // The same margin on both sides keeps the grid centred; the A–Z letters sit in the right one.
  const cellW = (width - SIDE * 2) / cols;
  const rowH = iconSize + (settings.showLabels ? 18 + Math.ceil(16 * fontScale) : 14);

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
    setResetToken(n => n + 1);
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
    if (sort === 'usage') {
      return [...list].sort((a, b) => (usage[b.key]?.count ?? 0) - (usage[a.key]?.count ?? 0) || name(a).localeCompare(name(b)));
    }
    if (sort === 'recent') {
      return [...list].sort((a, b) => b.installed - a.installed);
    }
    return [...list].sort((a, b) => name(a).localeCompare(name(b), undefined, {sensitivity: 'base'}));
  }, [visible, category, color, catMap, sort, renames, usage]);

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

  // ------------------------------------------------------------ A–Z slider
  const alphabetical = useMemo(() => {
    const name = (a: AppInfo) => renames[a.key] ?? a.label;
    return [...visible].sort((a, b) => name(a).localeCompare(name(b), undefined, {sensitivity: 'base'}));
  }, [visible, renames]);
  const letters = useMemo(() => lettersOf(alphabetical.map(a => renames[a.key] ?? a.label)), [alphabetical, renames]);

  // The slider shows the whole list, so filters make way for it.
  const startScrub = () => {
    setCategory(null);
    setColor(null);
    setColorMode(false);
    Keyboard.dismiss();
  };

  // Back to the usual order once the drawer is shut and out of sight.
  const opened = useRef(false);
  useEffect(() => {
    if (open) {
      opened.current = true;
      return;
    }
    if (!opened.current) {
      return;
    }
    const timer = setTimeout(() => setResetToken(n => n + 1), 380);
    return () => clearTimeout(timer);
  }, [open]);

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

  // ----------------------------------------------- swipe between categories
  const slide = useRef(new Animated.Value(0)).current;
  const chips = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const chipX = useRef<Record<string, number>>({});
  const onSwipe = (dx: number) => {
    const ids = [null, ...categories.filter(c => (counts[c.id] ?? 0) > 0).map(c => c.id)];
    const step = dx < 0 ? 1 : -1;
    const next = Math.max(0, ids.indexOf(category)) + step;
    if (next < 0 || next >= ids.length) {
      return;
    }
    native.haptic('tick');
    setCategory(ids[next]);
    chips.current?.scrollTo({x: Math.max(0, (chipX.current[ids[next] ?? ''] ?? 0) - width / 3), animated: true});
    // The next list glides in from the side it was pulled from, and finishes on its own.
    slide.setValue(step);
    Animated.timing(slide, {toValue: 0, duration: 200, useNativeDriver: true}).start();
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
    <GridIcon key={a.key} app={a} size={iconSize} width={w} showLabel={settings.showLabels} area={searching ? 'search' : 'drawer'} />
  );

  const drawerStyle = {
    // Rises and grows into place while the home screen fades out ahead of it.
    transform: [
      {translateY: drawerProgress.interpolate({inputRange: [0, 1], outputRange: [height * 0.4, 0]})},
      {scale: drawerProgress.interpolate({inputRange: [0, 1], outputRange: [0.94, 1]})},
    ],
    // Visible from the first frame, so the swipe is answered at once.
    opacity: drawerProgress.interpolate({inputRange: [0, 0.5, 1], outputRange: [0, 1, 1]}),
  };

  const visibleCats = categories.filter(c => (counts[c.id] ?? 0) > 0 || c.id === category);

  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, styles.drawer, {backgroundColor: t.drawerBg, paddingTop: insets.top + 8 + LID}, drawerStyle]}>
      <PullView
        style={styles.pull}
        pullEnabled={open}
        swipeEnabled={open && !searching && !showHidden}
        onSwipe={e => onSwipe(e.nativeEvent.dy)}
        onPull={e => onPull(e.nativeEvent.dy)}
        onPullEnd={e => onPullEnd(e.nativeEvent.dy, e.nativeEvent.vy)}>
        {/* Search bar */}
        <View style={styles.searchRow}>
          <View style={[styles.search, {backgroundColor: t.field, borderColor: t.panelBorder}]}>
            <Icon name="search" size={18} color={t.textFaint} style={styles.searchIcon} />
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
                <Icon name="x" size={17} color={t.textDim} />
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
            <Icon name="ellipsis-vertical" size={20} />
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
          <ScrollView ref={chips} horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow} contentContainerStyle={styles.filterContent} keyboardShouldPersistTaps="handled">
            <Chip label="All" active={!category} onPress={() => setCategory(null)} />
            {visibleCats.map(c => (
              <View key={c.id} onLayout={e => (chipX.current[c.id] = e.nativeEvent.layout.x)}>
              <Chip
                emoji={c.emoji}
                label={`${c.name}  ${counts[c.id] ?? 0}`}
                active={category === c.id}
                color={c.color}
                onPress={() => {
                  native.haptic('tick');
                  setCategory(category === c.id ? null : c.id);
                }}
                onLongPress={() => openOverlay({type: 'categoryEdit', id: c.id})}
              />
              </View>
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
              <View style={styles.resultGrid}>{results.map(a => renderIcon(a, (width - 40) / cols))}</View>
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
                      <Icon name="phone" />
                    </Pressable>
                    <Pressable hitSlop={6} onPress={() => native.openUrl(`smsto:${c.number}`)} style={[styles.contactBtn, {backgroundColor: t.field}]}>
                      <Icon name="message-square" />
                    </Pressable>
                    <Pressable
                      hitSlop={6}
                      onPress={() => native.openUrl(`https://wa.me/${c.number.replace(/[^0-9]/g, '')}`)}
                      style={[styles.contactBtn, {backgroundColor: t.field}]}>
                      <Icon name="message-circle" color="#25d366" />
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
                    <Txt>{s.label}</Txt>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={styles.block}>
              {web.map(w => (
                <Pressable key={w.url} onPress={() => native.openUrl(w.url)} style={[styles.webRow, {backgroundColor: t.chip}]}>
                  <Txt numberOfLines={1}>{w.label}</Txt>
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
          <Animated.View
            style={[
              styles.flex,
              {
                opacity: slide.interpolate({inputRange: [-1, 0, 1], outputRange: [0, 1, 0]}),
                transform: [{translateX: slide.interpolate({inputRange: [-1, 1], outputRange: [-48, 48]})}],
              },
            ]}>
            {suggestions.length && !category && !color ? (
              // Fades back with the other apps while the slider is in use; hiding it would jolt the list.
              <DimWhileScrubbing>
                <View style={styles.suggest}>
                  <Txt size={13} faint style={styles.suggestTitle}>
                    Suggested for now
                  </Txt>
                  <View style={styles.suggestGrid}>{suggestions.map(a => renderIcon(a))}</View>
                  <View style={[styles.divider, {backgroundColor: t.divider}]} />
                </View>
              </DimWhileScrubbing>
            ) : null}
            {!listed.length ? (
              <Txt dim style={styles.empty}>
                {color ? 'No apps in that colour here.' : category ? 'No apps in this category yet. Long-press an app > Categories to add one.' : 'Loading apps…'}
              </Txt>
            ) : null}
            <AppGrid
              style={styles.listWrap}
              apps={alphabetical}
              listed={listed}
              columns={cols}
              iconSize={iconSize}
              rowHeight={rowH}
              side={SIDE}
              bottom={insets.bottom + 24}
              middle={middle}
              resetToken={resetToken}
            />
          </Animated.View>
        )}
      </PullView>
      <AzStrip letters={letters} middle={middle + LID} visible={!searching && !showHidden} onStart={startScrub} />
    </Animated.View>
  );
}

/** Steps back with the other apps while a letter is held. */
function DimWhileScrubbing({children}: {children: React.ReactNode}) {
  const dimmed = runtime.use(s => s.scrub !== null);
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(opacity, {toValue: dimmed ? 0.25 : 1, duration: dimmed ? 100 : 140, useNativeDriver: true}).start();
  }, [dimmed, opacity]);
  return <Animated.View style={{opacity}}>{children}</Animated.View>;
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
  listWrap: {flex: 1, marginTop: 6},
  gridRow: {flexDirection: 'row', paddingHorizontal: SIDE},
  suggestGrid: {flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: SIDE},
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
});
