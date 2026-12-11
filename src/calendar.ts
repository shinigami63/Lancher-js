import {PermissionsAndroid} from 'react-native';
import {refreshSystem} from './bootstrap';
import {native} from './native';
import {runtime} from './store/store';

/** Asks to read the calendar, which is what lets a reminder always show and open its event. */
export async function allowCalendar() {
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
  refreshSystem();
  return r === 'granted';
}

export async function openReminder() {
  const before = runtime.get().system.nextReminder;
  if (!runtime.get().system.calendar) {
    await allowCalendar();
  }
  const r = runtime.get().system.nextReminder ?? before;
  if (r) {
    native.openCalendarEvent(r.eventId ?? 0, r.begin ?? r.at, r.end ?? r.at);
  }
}
