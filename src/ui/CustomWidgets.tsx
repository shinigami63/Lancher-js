import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Animated, Easing, StyleSheet, View} from 'react-native';
import LancherHtmlView from '../../specs/LancherHtmlViewNativeComponent';
import {launcher, runtime} from '../store/store';
import {useTheme} from '../theme';
import type {CustomWidget, WidgetPlace, WidgetPosition} from '../types';
import {newApps} from '../utils/newApps';
import {widgetDocument, widgetShown} from '../utils/widgetDoc';
import {widgetMessage} from '../widgets';

export const WIDGET_GAP = 8;

/** The custom widgets that are on screen now at one position, top to bottom. */
export function useShownWidgets(position: WidgetPosition): CustomWidget[] {
  const all = launcher.use(s => s.customWidgets);
  const media = runtime.use(s => s.media);
  const charging = runtime.use(s => !!s.system.charging);
  const dismissed = runtime.use(s => s.dismissedWidgets);
  return all.filter(w => w.position === position && widgetShown(w, media, charging, dismissed));
}

/** The live values handed to every widget page (see references/widgets.md in the skill). */
export function useWidgetFeed(place: WidgetPlace): string {
  const t = useTheme();
  const media = runtime.use(s => s.media);
  const system = runtime.use(s => s.system);
  const weather = runtime.use(s => s.weather);
  const city = launcher.use(s => s.settings.weather.city);
  const apps = runtime.use(s => s.apps);
  const hidden = launcher.use(s => s.hidden);
  const renames = launcher.use(s => s.renames);
  const customIcons = launcher.use(s => s.customIcons);
  const actions = runtime.use(s => s.actions);
  const recent = useMemo(() => newApps(apps, hidden, renames, customIcons), [apps, hidden, renames, customIcons]);
  return useMemo(
    () =>
      JSON.stringify({
        place,
        media,
        theme: {
          accent: t.accent,
          'on-accent': t.onAccent,
          text: t.text,
          'text-dim': t.textDim,
          panel: t.panel,
          'panel-border': t.panelBorder,
          chip: t.chip,
          'home-text': t.homeText,
        },
        system: {battery: system.battery, charging: system.charging, nextAlarm: system.nextAlarm},
        weather: weather ? {temp: weather.temp, code: weather.code, isDay: weather.isDay, city} : null,
        newApps: recent,
        actions,
      }),
    [place, t, media, system.battery, system.charging, system.nextAlarm, weather, city, recent, actions],
  );
}

/** A widget's page, filling its parent. */
export function HtmlFrame({widget, feed, onReady}: {widget: CustomWidget; feed: string; onReady?: () => void}) {
  const page = useMemo(() => widgetDocument(widget.html), [widget.html]);
  return (
    // Takes the touch, so home screen swipes and long-press leave the widget alone.
    <View
      style={StyleSheet.absoluteFill}
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}>
      <LancherHtmlView
        style={StyleSheet.absoluteFill}
        html={page}
        feed={feed}
        onWidgetMessage={e => {
          if (e.nativeEvent.message === '{"type":"ready"}') {
            onReady?.();
          } else {
            widgetMessage(widget.id, e.nativeEvent.message);
          }
        }}
      />
    </View>
  );
}

/** One home screen widget: grows in when its moment comes, folds away when it passes. */
function Slot({widget, feed, visible}: {widget: CustomWidget; feed: string; visible: boolean}) {
  const anim = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  // It grows in only once its page has drawn, so no empty box or placeholder flashes by.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!mounted) {
      setReady(false);
    } else if (!ready) {
      const fallback = setTimeout(() => setReady(true), 1500);
      return () => clearTimeout(fallback);
    }
  }, [mounted, ready]);
  // While folding away it keeps showing what it had, not "nothing playing".
  const frozen = useRef(feed);
  if (visible) {
    frozen.current = feed;
  }
  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (!ready) {
        return;
      }
    }
    const run = Animated.timing(anim, {
      toValue: visible ? 1 : 0,
      duration: visible ? 380 : 240,
      easing: visible ? Easing.out(Easing.cubic) : Easing.inOut(Easing.cubic),
      // The height moves too, which the native driver cannot do.
      useNativeDriver: false,
    });
    run.start(({finished}) => {
      if (finished && !visible) {
        setMounted(false);
      }
    });
    return () => run.stop();
  }, [visible, ready, anim]);
  if (!mounted && !visible) {
    return null;
  }
  const grow = {height: anim.interpolate({inputRange: [0, 1], outputRange: [0, widget.height + WIDGET_GAP]})};
  const rise = {
    height: widget.height,
    opacity: anim,
    transform: [
      {translateY: anim.interpolate({inputRange: [0, 1], outputRange: [28, 0]})},
      {scale: anim.interpolate({inputRange: [0, 1], outputRange: [0.92, 1]})},
    ],
  };
  return (
    <Animated.View style={[styles.slot, grow]}>
      <Animated.View style={[styles.card, rise]}>
        <HtmlFrame widget={widget} feed={frozen.current} onReady={() => setReady(true)} />
      </Animated.View>
    </Animated.View>
  );
}

/** The custom widgets of one home screen position. */
export function CustomWidgets({position}: {position: 'top' | 'bottom'}) {
  const all = launcher.use(s => s.customWidgets);
  const shown = useShownWidgets(position);
  const feed = useWidgetFeed('home');
  return (
    <>
      {all
        .filter(w => w.position === position)
        .map(w => (
          <Slot key={w.id} widget={w} feed={feed} visible={shown.some(x => x.id === w.id)} />
        ))}
    </>
  );
}

const styles = StyleSheet.create({
  slot: {overflow: 'hidden'},
  card: {marginHorizontal: 14, marginTop: WIDGET_GAP},
});
