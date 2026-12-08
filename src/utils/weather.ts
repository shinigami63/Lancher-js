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

export async function fetchWeather(lat: number, lon: number, unit: 'c' | 'f') {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min' +
    `&timezone=auto&forecast_days=1${unit === 'f' ? '&temperature_unit=fahrenheit' : ''}`;
  const res = await fetch(url);
  const json = await res.json();
  return {
    temp: Math.round(json.current.temperature_2m),
    code: json.current.weather_code as number,
    isDay: json.current.is_day === 1,
    max: Math.round(json.daily?.temperature_2m_max?.[0]),
    min: Math.round(json.daily?.temperature_2m_min?.[0]),
    at: Date.now(),
  };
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
