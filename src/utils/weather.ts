export interface GeoResult {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

export async function geocode(city: string): Promise<GeoResult[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(city)}`;
  const res = await fetch(url);
  const json = await res.json();
  return (json.results ?? []) as GeoResult[];
}

export interface HourForecast {
  /** The city's own clock, "2026-12-08T19:00". */
  time: string;
  temp: number;
  code: number;
  isDay: boolean;
  /** Chance (%) and amount of rain or snow during the hour that starts at `time`. */
  chance: number;
  rain: number;
}

export interface DayForecast {
  date: string;
  code: number;
  max: number;
  min: number;
  rain: number;
  chance: number;
  wind: number;
  uv: number;
  sunrise: string;
  sunset: string;
}

export interface Weather {
  temp: number;
  code: number;
  isDay: boolean;
  max: number;
  min: number;
  feels: number;
  humidity: number;
  /** The city's own time of this reading. */
  time: string;
  hours: HourForecast[];
  days: DayForecast[];
  unit: 'c' | 'f';
  at: number;
}

export function parseForecast(json: any, unit: 'c' | 'f'): Weather {
  const cur = json.current;
  const h = json.hourly ?? {};
  const d = json.daily ?? {};
  // Open-Meteo dates rain by the hour that has just ended, so an hour's rain is the next entry's.
  const hours: HourForecast[] = (h.time ?? []).map((time: string, i: number) => ({
    time,
    temp: Math.round(h.temperature_2m[i]),
    code: h.weather_code[i],
    isDay: h.is_day[i] === 1,
    chance: h.precipitation_probability[i + 1] ?? h.precipitation_probability[i] ?? 0,
    rain: h.precipitation[i + 1] ?? 0,
  }));
  const days: DayForecast[] = (d.time ?? []).map((date: string, i: number) => ({
    date,
    code: d.weather_code[i],
    max: Math.round(d.temperature_2m_max[i]),
    min: Math.round(d.temperature_2m_min[i]),
    rain: d.precipitation_sum[i] ?? 0,
    chance: d.precipitation_probability_max[i] ?? 0,
    wind: Math.round(d.wind_speed_10m_max[i] ?? 0),
    uv: Math.round(d.uv_index_max[i] ?? 0),
    sunrise: d.sunrise[i],
    sunset: d.sunset[i],
  }));
  return {
    temp: Math.round(cur.temperature_2m),
    code: cur.weather_code,
    isDay: cur.is_day === 1,
    max: days[0]?.max ?? Math.round(cur.temperature_2m),
    min: days[0]?.min ?? Math.round(cur.temperature_2m),
    feels: Math.round(cur.apparent_temperature),
    humidity: Math.round(cur.relative_humidity_2m),
    time: cur.time,
    hours,
    days,
    unit,
    at: Date.now(),
  };
}

export async function fetchWeather(lat: number, lon: number, unit: 'c' | 'f'): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,precipitation,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,' +
    'precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset' +
    '&timezone=auto&forecast_days=7' +
    (unit === 'f' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch' : '');
  const res = await fetch(url);
  return parseForecast(await res.json(), unit);
}

/** The next 24 hours for today; the whole day for the ones after it. */
export function hoursFor(w: Weather, day: number): HourForecast[] {
  if (day === 0) {
    const from = w.hours.findIndex(h => h.time.slice(0, 13) >= w.time.slice(0, 13));
    return from < 0 ? [] : w.hours.slice(from, from + 24);
  }
  const date = w.days[day]?.date;
  return w.hours.filter(h => h.time.slice(0, 10) === date);
}

/** The most likely rain, the total and the worst weather over some hours. */
export function outlook(hours: HourForecast[]): {chance: number; rain: number; code: number} {
  return {
    chance: Math.max(0, ...hours.map(h => h.chance)),
    rain: hours.reduce((sum, h) => sum + h.rain, 0),
    code: Math.max(0, ...hours.map(h => h.code)),
  };
}

export function hourLabel(time: string, clock24h: boolean): string {
  const h = Number(time.slice(11, 13));
  if (clock24h) {
    return `${time.slice(11, 13)}:00`;
  }
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
}

export function amount(rain: number, unit: 'c' | 'f'): string {
  return unit === 'f' ? `${rain.toFixed(2)} in` : `${rain.toFixed(1)} mm`;
}

const isSnow = (code: number) => (code >= 71 && code <= 77) || code === 85 || code === 86;

/** One line saying when it will rain and how much, for the hours on screen. */
export function rainSummary(hours: HourForecast[], unit: 'c' | 'f', clock24h: boolean): string {
  const wet = hours.map(h => h.chance >= 50 || h.rain >= (unit === 'f' ? 0.01 : 0.2));
  const first = wet.indexOf(true);
  if (first < 0) {
    return 'No rain expected';
  }
  let end = first;
  while (wet[end + 1]) {
    end += 1;
  }
  const word = isSnow(hours[first].code) ? 'Snow' : 'Rain';
  const total = hours.reduce((sum, h) => sum + h.rain, 0);
  const much = total > 0 ? ` · about ${amount(total, unit)}` : '';
  const start = hourLabel(hours[first].time, clock24h);
  const stop = hours[end + 1] ? hourLabel(hours[end + 1].time, clock24h) : null;
  let when: string;
  if (first === 0 && !stop) {
    when = `${word} throughout`;
  } else if (!stop) {
    when = `${word} from ${start}`;
  } else {
    when = `${word} ${start} to ${stop}`;
    if (wet.indexOf(true, end + 1) >= 0) {
      when += ', and again later';
    }
  }
  return when + much;
}

export function describeWeather(code: number, isDay: boolean): {icon: string; text: string} {
  if (code === 0) {
    return {icon: isDay ? '☀️' : '🌙', text: 'Clear'};
  }
  if (code <= 2) {
    return {icon: isDay ? '🌤️' : '☁️', text: 'Partly cloudy'};
  }
  if (code === 3) {
    return {icon: '☁️', text: 'Cloudy'};
  }
  if (code === 45 || code === 48) {
    return {icon: '🌫️', text: 'Fog'};
  }
  if (code >= 51 && code <= 57) {
    return {icon: '🌦️', text: 'Drizzle'};
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return {icon: '🌧️', text: 'Rain'};
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return {icon: '❄️', text: 'Snow'};
  }
  if (code >= 95) {
    return {icon: '⛈️', text: 'Storm'};
  }
  return {icon: '🌡️', text: ''};
}
