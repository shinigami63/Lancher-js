import React, {useEffect, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {refreshWeather} from '../bootstrap';
import {openReminder} from '../calendar';
import {native} from '../native';
import {chooseClockStyle} from '../store/actions';
import {launcher, openOverlay, runtime} from '../store/store';
import {Icon, iconFor, IconName} from './Icon';
import {Theme, useTheme} from '../theme';
import {describeWeather} from '../utils/weather';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function useNow(seconds: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      const wait = seconds ? 1000 - d.getMilliseconds() : 60000 - d.getSeconds() * 1000 - d.getMilliseconds();
      timer = setTimeout(tick, wait + 15);
    };
    tick();
    return () => clearTimeout(timer);
  }, [seconds]);
  return now;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function formatTime(d: Date, h24: boolean, seconds = false) {
  let h = d.getHours();
  let suffix = '';
  if (!h24) {
    suffix = h >= 12 ? ' PM' : ' AM';
    h = h % 12 || 12;
  }
  return {main: `${h24 ? pad(h) : h}:${pad(d.getMinutes())}${seconds ? ':' + pad(d.getSeconds()) : ''}`, suffix, h, m: d.getMinutes()};
}

function greeting(h: number) {
  if (h < 5) {
    return 'Good night';
  }
  if (h < 12) {
    return 'Good morning';
  }
  if (h < 18) {
    return 'Good afternoon';
  }
  return 'Good evening';
}

function AnalogClock({now, size, t}: {now: Date; size: number; t: Theme}) {
  const h = (now.getHours() % 12) + now.getMinutes() / 60;
  const m = now.getMinutes() + now.getSeconds() / 60;
  const hand = (len: number, width: number, deg: number, color: string) => (
    <View
      style={{
        position: 'absolute',
        width,
        height: len * 2,
        left: size / 2 - width / 2,
        top: size / 2 - len,
        transform: [{rotate: `${deg}deg`}],
      }}>
      <View style={{height: len, backgroundColor: color, borderRadius: width / 2}} />
    </View>
  );
  return (
    <View style={{width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: t.homeTextDim}}>
      {Array.from({length: 12}).map((_, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            width: 3,
            height: size,
            left: size / 2 - 1.5,
            top: 0,
            transform: [{rotate: `${i * 30}deg`}],
          }}>
          <View style={{height: i % 3 === 0 ? 10 : 5, marginTop: 6, backgroundColor: t.homeTextDim, borderRadius: 1.5}} />
        </View>
      ))}
      {hand(size * 0.26, 5, h * 30, t.homeText)}
      {hand(size * 0.38, 3.5, m * 6, t.homeText)}
      {hand(size * 0.42, 1.5, now.getSeconds() * 6, t.accent)}
      <View style={[styles.analogDot, {left: size / 2 - 5, top: size / 2 - 5, backgroundColor: t.accent}]} />
    </View>
  );
}

export function Header() {
  const t = useTheme();
  const st = launcher.use(s => s.settings);
  const system = runtime.use(s => s.system);
  const weather = runtime.use(s => s.weather);
  const now = useNow(st.showSeconds || st.clockStyle === 'analog');
  const time = formatTime(now, st.clock24h, st.showSeconds);
  const shadow = {textShadowColor: t.homeShadow, textShadowOffset: {width: 0, height: 1}, textShadowRadius: 6};
  const date = `${DAYS[now.getDay()]}, ${MONTHS[now.getMonth()].slice(0, 3)} ${now.getDate()}`;

  const info: {key: string; icon?: IconName; text: string; onPress?: () => void}[] = [];
  if (st.showDate) info.push({key: 'date', text: date, onPress: () => native.openSystem('calendar')});
  if (st.weather.enabled && weather) {
    const w = describeWeather(weather.code, weather.isDay);
    info.push({
      key: 'weather',
      icon: iconFor(w.icon),
      text: `${weather.temp}°`,
      onPress: () => {
        refreshWeather(true);
        openOverlay({type: 'weather'});
      },
    });
  }
  if (st.showBattery && system.battery !== undefined && system.battery >= 0) {
    info.push({key: 'battery', icon: system.charging ? 'battery-charging' : 'battery-medium', text: `${system.battery}%`, onPress: () => native.openSystem('battery')});
  }
  // Only what is due within a day.
  const due = (at?: number): at is number => at !== undefined && at > Date.now() && at - Date.now() < 24 * 3600 * 1000;
  const clockTime = (at: number) => {
    const a = formatTime(new Date(at), st.clock24h);
    return `${a.main}${a.suffix}`;
  };
  if (st.showAlarm && due(system.nextAlarm)) {
    info.push({key: 'alarm', icon: 'alarm-clock', text: clockTime(system.nextAlarm), onPress: () => native.openSystem('alarms')});
  }
  const reminder = system.nextReminder?.at;
  if (st.showCalendar && due(reminder)) {
    info.push({key: 'reminder', icon: 'calendar-days', text: clockTime(reminder), onPress: openReminder});
  }

  const openClock = () => native.openSystem('alarms');
  const holdClock = () => {
    native.haptic('long');
    chooseClockStyle();
  };
  const big = st.clockStyle === 'big';
  const fontThin = t.font ?? 'sans-serif-thin';

  return (
    <View style={styles.wrap}>
      {st.showGreeting ? (
        <Text style={[styles.greeting, shadow, {color: t.homeTextDim, fontFamily: t.fontLight}]}>{greeting(now.getHours())}</Text>
      ) : null}
      {st.clockStyle === 'analog' ? (
        <Pressable testID="clock" onPress={openClock} onLongPress={holdClock} style={styles.analogWrap}>
          <AnalogClock now={now} size={150} t={t} />
        </Pressable>
      ) : st.clockStyle === 'stacked' ? (
        <Pressable testID="clock" onPress={openClock} onLongPress={holdClock}>
          <Text style={[styles.stacked, shadow, {color: t.homeText, fontFamily: t.fontStrong}]}>{pad(time.h)}</Text>
          <Text style={[styles.stacked, styles.stackedMin, shadow, {color: t.accent, fontFamily: t.fontStrong}]}>{pad(time.m)}</Text>
        </Pressable>
      ) : st.clockStyle !== 'none' ? (
        <Pressable testID="clock" onPress={openClock} onLongPress={holdClock} style={styles.timeRow}>
          <Text
            style={[
              big ? styles.big : styles.minimal,
              shadow,
              {color: t.homeText, fontFamily: big ? fontThin : t.fontLight},
            ]}>
            {time.main}
          </Text>
          {time.suffix ? <Text style={[styles.suffix, shadow, {color: t.homeTextDim, fontFamily: t.fontLight}]}>{time.suffix}</Text> : null}
        </Pressable>
      ) : null}
      <View style={styles.infoRow}>
        {info.map((i, idx) => (
          <Pressable key={i.key} onPress={i.onPress} hitSlop={8} style={styles.infoItem}>
            {idx > 0 ? <Text style={[styles.dot, {color: t.homeTextDim}]}>·</Text> : null}
            {i.icon ? <Icon name={i.icon} size={15} color={t.homeTextDim} style={[shadow, styles.infoIcon]} /> : null}
            <Text style={[styles.info, shadow, {color: t.homeTextDim, fontFamily: t.font}]}>{i.text}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {paddingHorizontal: 26, paddingTop: 18},
  greeting: {fontSize: 17, marginBottom: 2, letterSpacing: 0.3},
  timeRow: {flexDirection: 'row', alignItems: 'flex-end'},
  big: {fontSize: 86, letterSpacing: -2, includeFontPadding: false, lineHeight: 96},
  minimal: {fontSize: 46, includeFontPadding: false},
  suffix: {fontSize: 20, marginLeft: 6, marginBottom: 16},
  stacked: {fontSize: 92, lineHeight: 94, letterSpacing: -2, includeFontPadding: false},
  stackedMin: {marginTop: -10},
  analogWrap: {marginVertical: 8},
  analogDot: {position: 'absolute', width: 10, height: 10, borderRadius: 5},
  infoRow: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 4},
  infoItem: {flexDirection: 'row', alignItems: 'center'},
  infoIcon: {marginRight: 5},
  info: {fontSize: 15.5, letterSpacing: 0.2},
  dot: {marginHorizontal: 8, fontSize: 15},
});
