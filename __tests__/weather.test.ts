import {hourLabel, hoursFor, outlook, parseForecast, rainSummary} from '../src/utils/weather';

const pad = (n: number) => String(n).padStart(2, '0');
const time = Array.from({length: 48}, (_, i) => `2026-12-${i < 24 ? '08' : '09'}T${pad(i % 24)}:00`);
const flat = <T>(v: T) => time.map(() => v);
// Rain falls from 15:00 to 17:00 on the 8th: Open-Meteo files it under 16:00 and 17:00.
const rain = time.map((_, i) => (i === 16 || i === 17 ? 1.5 : 0));
const w = parseForecast(
  {
    current: {time: '2026-12-08T12:30', temperature_2m: 11.4, apparent_temperature: 8.1, relative_humidity_2m: 60, weather_code: 2, is_day: 1},
    hourly: {time, temperature_2m: flat(11), weather_code: flat(61), is_day: flat(1), precipitation: rain, precipitation_probability: rain.map(r => (r ? 80 : 10))},
    daily: {
      time: ['2026-12-08', '2026-12-09'],
      weather_code: [61, 2],
      temperature_2m_max: [11.7, 13.7],
      temperature_2m_min: [9, 10.8],
      precipitation_sum: [3, 0],
      precipitation_probability_max: [80, 10],
      wind_speed_10m_max: [24, 20],
      uv_index_max: [2.1, 3.3],
      sunrise: ['2026-12-08T06:30', '2026-12-09T06:31'],
      sunset: ['2026-12-08T16:29', '2026-12-09T16:29'],
    },
  },
  'c',
);

it('shows the next 24 hours from the current one, and whole days after today', () => {
  expect(hoursFor(w, 0)).toHaveLength(24);
  expect(hoursFor(w, 0)[0].time).toBe('2026-12-08T12:00');
  expect(hoursFor(w, 1)[0].time).toBe('2026-12-09T00:00');
});

it('says when it will rain, in the hour it falls', () => {
  expect(rainSummary(hoursFor(w, 0), 'c', false)).toBe('Rain 3 PM to 5 PM · about 3.0 mm');
  expect(rainSummary(hoursFor(w, 1), 'c', false)).toBe('No rain expected');
});

it('formats hours both ways', () => {
  expect(hourLabel('2026-12-08T00:00', false)).toBe('12 AM');
  expect(hourLabel('2026-12-08T15:00', true)).toBe('15:00');
});

it('leaves out rain that has already fallen', () => {
  const evening = hoursFor(w, 0).filter(h => h.time >= '2026-12-08T19:00' && h.time < '2026-12-09');
  expect(outlook(evening)).toEqual({chance: 10, rain: 0, code: 61});
  expect(outlook(hoursFor(w, 0))).toEqual({chance: 80, rain: 3, code: 61});
});
