'use strict';

// Works out when an alarm rings, and says it the way people do.
// An alarm is { id, what, at, days }. at: when it rings next. days: the weekdays it comes back on, empty for just once.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// The first time after now with the same time on the clock, on one of these days. Without days, any day will do.
function next(at, days, now) {
  const time = new Date(at);
  while (time <= now || days.length && !days.includes(DAYS[time.getDay()])) time.setDate(time.getDate() + 1);
  return time.getTime();
}

// Turns what Claude asks for into { at, days }. If it makes no sense, the error tells Claude what to do instead.
function plan({ in_minutes: minutes, time, date, days = [] }, now) {
  if (minutes !== undefined) {
    if (!(minutes > 0 && minutes * MINUTE <= 366 * DAY)) throw new Error('in_minutes has to be more than 0, and at most a year.');
    return { at: now + minutes * MINUTE, days: [] };
  }
  const [, hour, minute] = /^(\d\d?):(\d\d)$/.exec(time ?? '') ?? [];
  if (!(hour < 24 && minute < 60)) throw new Error('Give in_minutes, or a time on the 24-hour clock such as "07:30".');
  if (!days.every(day => DAYS.includes(day))) throw new Error(`days can only be: ${DAYS.join(', ')}.`);
  if (date) {
    const [year, month, day] = date.split('-').map(Number);
    const at = new Date(year, month - 1, day, hour, minute);
    if (at.getDate() !== day || at.getMonth() !== month - 1) throw new Error('Give a real date, such as "2027-01-31".');
    if (at <= now) throw new Error('That moment has already passed.');
    return { at: at.getTime(), days: [] };
  }
  return { at: next(new Date(now).setHours(hour, minute, 0, 0), days, now), days };
}

const clock = at => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const midnight = at => new Date(at).setHours(0, 0, 0, 0);
const capital = word => word[0].toUpperCase() + word.slice(1);

function everyDay(days) {
  const weekend = days.filter(day => day === 'saturday' || day === 'sunday').length;
  if (days.length === 7) return 'every day';
  if (days.length === 5 && !weekend) return 'every weekday';
  return `every ${new Intl.ListFormat('en-GB').format(DAYS.filter(day => days.includes(day)).map(capital))}`;
}

// "today at 7:00 PM", "tomorrow at 7:00 AM", "Friday at 7:00 AM", "31 January at 7:00 AM" or "every weekday at 7:00 AM"
function when({ at, days = [] }, now = Date.now()) {
  const ahead = Math.round((midnight(at) - midnight(now)) / DAY);
  const day = days.length ? everyDay(days)
    : ahead === 0 ? 'today'
    : ahead === 1 ? 'tomorrow'
    : ahead > 1 && ahead < 7 ? capital(DAYS[new Date(at).getDay()])
    : new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return `${day} at ${clock(at)}`;
}

// "20 min", "9 h 40 min" or "3 days"
function howLong(time) {
  const minutes = Math.max(1, Math.round(time / MINUTE));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  return `${Math.round(minutes / 60 / 24)} days`;
}

module.exports = { DAYS, plan, next, when, clock, howLong };
