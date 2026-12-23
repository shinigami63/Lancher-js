import React, {useEffect, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, View} from 'react-native';
import {refreshWeather} from '../bootstrap';
import {native} from '../native';
import {launcher, runtime} from '../store/store';
import {useTheme} from '../theme';
import {amount, describeWeather, hourLabel, hoursFor, outlook, rainSummary} from '../utils/weather';
import {Glyph, Icon} from './Icon';
import {Sheet, Txt} from './kit';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const BAR = 34;

function dayName(date: string, index: number): string {
  if (index === 0) {
    return 'Today';
  }
  const [y, m, d] = date.split('-').map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** The forecast behind the weather on the home screen: hour by hour, and the week. */
export function WeatherPanel() {
  const t = useTheme();
  const st = launcher.use(s => s.settings);
  const w = runtime.use(s => s.weather);
  const [picked, setPicked] = useState(0);
  const day = w?.days[picked] ? picked : 0;
  const info = w?.days[day];

  // A widget can open this sheet with the home weather line off, so it fetches for itself.
  useEffect(() => {
    refreshWeather();
  }, []);

  const refresh = (
    <Pressable
      hitSlop={14}
      accessibilityLabel="Refresh the forecast"
      onPress={() => {
        native.haptic('tick');
        refreshWeather(true);
      }}>
      <Icon name="refresh-cw" size={19} color={t.textDim} />
    </Pressable>
  );

  if (!w || !info) {
    return (
      <Sheet title={st.weather.city} right={refresh} swipeDown solid>
        <Txt dim style={styles.empty}>
          No forecast yet. Check your connection.
        </Txt>
      </Sheet>
    );
  }

  const today = day === 0;
  const look = today ? describeWeather(w.code, w.isDay) : describeWeather(info.code, true);
  const hours = hoursFor(w, day);
  // The same hours as on screen, so a wet morning that has passed does not read as rain to come.
  const shown = outlook(hours);
  const rainy = hours.some(h => h.rain > 0);
  const tonight = outlook(hoursFor(w, 0).filter(h => h.time.slice(0, 10) === w.days[0].date));
  const speed = w.unit === 'f' ? 'mph' : 'km/h';
  const stats = [
    {label: 'Rain chance', value: `${shown.chance}%`},
    {label: today ? 'Rain, next 24h' : 'Rain total', value: amount(shown.rain, w.unit)},
    {label: 'Wind up to', value: `${info.wind} ${speed}`},
    {label: 'UV index', value: String(info.uv)},
    {label: 'Sunrise', value: clock(info.sunrise, st.clock24h)},
    {label: 'Sunset', value: clock(info.sunset, st.clock24h)},
  ];

  return (
    <Sheet title={st.weather.city} right={refresh} swipeDown solid>
      <View style={styles.now}>
        <Txt size={54} weight="light" style={styles.bigTemp}>
          {today ? w.temp : info.max}°
        </Txt>
        <View style={styles.nowText}>
          <View style={styles.look}>
            <Glyph emoji={look.icon} size={18} color={t.text} />
            <Txt size={17} weight="strong">
              {look.text}
            </Txt>
          </View>
          <Txt size={13.5} dim>
            {today ? `Feels like ${w.feels}° · Humidity ${w.humidity}%` : dayName(info.date, day)}
          </Txt>
          <Txt size={13.5} dim>
            High {info.max}° · Low {info.min}°
          </Txt>
        </View>
      </View>

      <View style={[styles.card, styles.rain, {backgroundColor: t.chip}]}>
        <Txt size={14.5}>{rainSummary(hours, w.unit, st.clock24h)}</Txt>
      </View>

      <View style={[styles.card, {backgroundColor: t.chip}]}>
        <ScrollView key={day} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hours}>
          {hours.map((h, i) => (
            <View key={h.time} style={styles.hour}>
              <Txt size={12.5} dim>
                {today && i === 0 ? 'Now' : hourLabel(h.time, st.clock24h)}
              </Txt>
              <Glyph emoji={describeWeather(h.code, h.isDay).icon} size={20} color={t.text} style={styles.hourIcon} />
              <Txt size={15} weight="strong">
                {h.temp}°
              </Txt>
              <View style={[styles.track, {backgroundColor: t.field}]}>
                <View style={[styles.fill, {height: (BAR * h.chance) / 100, backgroundColor: t.accent}]} />
              </View>
              <Txt size={12} color={h.chance >= 50 ? t.text : t.textDim}>
                {h.chance}%
              </Txt>
              {rainy ? (
                <Txt size={11} faint>
                  {h.rain > 0 ? amount(h.rain, w.unit) : ' '}
                </Txt>
              ) : null}
            </View>
          ))}
        </ScrollView>
      </View>

      <View style={[styles.card, styles.stats, {backgroundColor: t.chip}]}>
        {stats.map(s => (
          <View key={s.label} style={styles.stat}>
            <Txt size={12} dim>
              {s.label}
            </Txt>
            <Txt size={15.5} weight="strong">
              {s.value}
            </Txt>
          </View>
        ))}
      </View>

      <View style={[styles.card, {backgroundColor: t.chip}]}>
        {w.days.map((d, i) => {
          const ahead = i === 0 ? tonight : d;
          return (
            <Pressable
              key={d.date}
              onPress={() => {
                native.haptic('tick');
                setPicked(i);
              }}
              style={[styles.day, i === day && {backgroundColor: t.chipActive}]}>
              <Txt size={14.5} style={styles.dayName}>
                {dayName(d.date, i)}
              </Txt>
              <Glyph emoji={describeWeather(ahead.code, true).icon} color={t.text} />
              <Txt size={13} dim style={styles.dayChance}>
                {ahead.chance >= 20 ? `${ahead.chance}%` : ''}
              </Txt>
              <Txt size={14.5} dim>
                {d.min}°
              </Txt>
              <Txt size={14.5} weight="strong" style={styles.dayMax}>
                {d.max}°
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

function clock(time: string, clock24h: boolean): string {
  const h = Number(time.slice(11, 13));
  const m = time.slice(14, 16);
  return clock24h ? `${time.slice(11, 13)}:${m}` : `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

const styles = StyleSheet.create({
  look: {flexDirection: 'row', alignItems: 'center', gap: 7},
  empty: {textAlign: 'center', paddingVertical: 24},
  now: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6},
  bigTemp: {minWidth: 108, includeFontPadding: false},
  nowText: {flex: 1, gap: 2, paddingLeft: 8},
  card: {borderRadius: 20, overflow: 'hidden', marginTop: 12},
  rain: {paddingHorizontal: 16, paddingVertical: 12},
  hours: {paddingHorizontal: 6, paddingVertical: 12},
  // Narrow enough that part of a seventh hour shows, so the row reads as scrollable.
  hour: {width: 54, alignItems: 'center', gap: 4},
  hourIcon: {includeFontPadding: false},
  track: {width: 8, height: BAR, borderRadius: 4, justifyContent: 'flex-end', overflow: 'hidden'},
  fill: {width: 8, borderRadius: 4},
  stats: {flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 4},
  stat: {width: '33.33%', alignItems: 'center', paddingVertical: 9, gap: 2},
  day: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11},
  dayName: {flex: 1},
  dayIcon: {width: 34, textAlign: 'center'},
  dayChance: {width: 48, textAlign: 'right', marginRight: 14},
  dayMax: {width: 40, textAlign: 'right'},
});
