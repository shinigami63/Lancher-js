import React, {useEffect, useRef, useState} from 'react';
import {Animated, StatusBar, StyleSheet, View} from 'react-native';
import {SafeAreaProvider, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useBootstrap} from './bootstrap';
import {native} from './native';
import {launcher, overlayKey, runtime} from './store/store';
import type {Overlay} from './store/store';
import {useTheme} from './theme';
import {AppMenu} from './ui/AppMenu';
import {AppCategories, CategoriesManager, CategoryEditor} from './ui/Categories';
import {AppPicker, Choice, HomeMenu, IconEditor, Prompt, Welcome} from './ui/Dialogs';
import {Drawer} from './ui/Drawer';
import {FolderView} from './ui/FolderView';
import {HomeScreen} from './ui/HomeScreen';
import {Leaving, LEAVE_MS, Txt} from './ui/kit';
import {SettingsScreen} from './ui/Settings';
import {WidgetPanel} from './ui/WidgetPanel';
import {WidgetPicker, WidgetsManager} from './ui/Widgets';

function renderOverlay(o: Overlay) {
  switch (o.type) {
    case 'appMenu':
      return <AppMenu o={o} />;
    case 'folder':
      return <FolderView id={o.id} />;
    case 'settings':
      return <SettingsScreen page={o.page} />;
    case 'categories':
      return <CategoriesManager />;
    case 'categoryEdit':
      return <CategoryEditor id={o.id} />;
    case 'appCategories':
      return <AppCategories appKey={o.key} />;
    case 'prompt':
      return <Prompt o={o} />;
    case 'choice':
      return <Choice o={o} />;
    case 'appPicker':
      return <AppPicker o={o} />;
    case 'iconEditor':
      return <IconEditor appKey={o.key} />;
    case 'widgets':
      return <WidgetsManager />;
    case 'widgetPicker':
      return <WidgetPicker target={o.target} />;
    case 'homeMenu':
      return <HomeMenu />;
    case 'welcome':
      return <Welcome />;
    default:
      return null;
  }
}

/** Menus, folders and settings. A closed one stays on screen just long enough to ease out. */
function Overlays() {
  const overlays = runtime.use(s => s.overlays);
  const [state, setState] = useState(() => ({seen: overlays, shown: overlays}));
  if (state.seen !== overlays) {
    const kept = new Set(state.shown);
    setState({seen: overlays, shown: [...state.shown, ...overlays.filter(o => !kept.has(o))]});
  }
  const live = new Set(overlays);
  const gone = state.shown.filter(o => !live.has(o));
  const goneKey = gone.map(overlayKey).join(',');

  useEffect(() => {
    if (!goneKey) {
      return;
    }
    const done = new Set(goneKey.split(',').map(Number));
    const timer = setTimeout(
      () => setState(s => ({...s, shown: s.shown.filter(o => !done.has(overlayKey(o)))})),
      LEAVE_MS + 20,
    );
    return () => clearTimeout(timer);
  }, [goneKey]);

  return (
    <>
      {state.shown.map(o => (
        <Leaving.Provider key={overlayKey(o)} value={!live.has(o)}>
          <View style={StyleSheet.absoluteFill} pointerEvents={live.has(o) ? 'auto' : 'none'}>
            {renderOverlay(o)}
          </View>
        </Leaving.Provider>
      ))}
    </>
  );
}

function Toast() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const toast = runtime.use(s => s.toast);
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {toValue: toast ? 1 : 0, duration: 180, useNativeDriver: true}).start();
  }, [toast, anim]);
  if (!toast) {
    return null;
  }
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        {
          bottom: insets.bottom + 110,
          backgroundColor: t.panelStrong,
          borderColor: t.panelBorder,
          opacity: anim,
          transform: [{translateY: anim.interpolate({inputRange: [0, 1], outputRange: [16, 0]})}],
        },
      ]}>
      <Txt size={14.5}>{toast.text}</Txt>
    </Animated.View>
  );
}

/** On its own, so opening the drawer or the panel does not redraw the whole launcher. */
function SystemBars() {
  const t = useTheme();
  const drawerOpen = runtime.use(s => s.drawerOpen);
  const panelOpen = runtime.use(s => !!s.panel?.open);
  const overlays = runtime.use(s => s.overlays.length);
  const lightBars = (drawerOpen || panelOpen || overlays > 0) ? !t.dark : t.homeText !== '#ffffff';
  const steady = launcher.use(s => s.settings.steadyScreen);
  useEffect(() => {
    native.setSteadyScreen(steady);
  }, [steady]);
  return <StatusBar barStyle={lightBars ? 'dark-content' : 'light-content'} />;
}

function Root() {
  useBootstrap();
  return (
    <View style={styles.root}>
      <SystemBars />
      <HomeScreen />
      <Drawer />
      <WidgetPanel />
      <Overlays />
      <Toast />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: 'transparent'},
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '86%',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
