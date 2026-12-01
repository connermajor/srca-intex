// =====================================================================================================
// src/lib/business-days.js: counting business days, for "flag inquiries with no staff response after 5 business days".
//
// Decisions:
//   * A business day is Monday to Friday. Weekends never count. Holidays can be passed in as "YYYY-MM-DD" text (SRCA staff are in
//     the Solomon Islands and the board is in the US, so the holiday list is SRCA's to supply; the default is none).
//   * A "day" is a UTC calendar day. That is simple and predictable; the worst case is an inquiry sent late on a Friday evening in
//     Honiara counting as Saturday UTC (and so starting its clock on Monday), which is generous to staff by at most a day.
//   * Due date: count forward from the day AFTER the inquiry arrived, counting only business days. An inquiry that arrives on
//     Monday is due Monday of the next week. It is OVERDUE from the day after its due date, so staff get the whole fifth day.
// =====================================================================================================
const DAY_MS = 24 * 60 * 60 * 1000;

/** "2026-12-04" for a Date, in UTC. */
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const startOfDay = (d) => { const x = new Date(d); return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())); };

function isBusinessDay(date, holidays = []) {
  const weekday = new Date(date).getUTCDay();             // 0 = Sunday, 6 = Saturday
  return weekday !== 0 && weekday !== 6 && !new Set(holidays).has(dayKey(date));
}

/** The date (a Date at 00:00 UTC) that is `count` business days after `start`. */
function addBusinessDays(start, count, holidays = []) {
  let day = startOfDay(start);
  let left = count;
  while (left > 0) {
    day = new Date(day.getTime() + DAY_MS);
    if (isBusinessDay(day, holidays)) left -= 1;
  }
  return day;
}

/** When must staff have replied by? */
const dueDate = (receivedAt, { days = 5, holidays = [] } = {}) => addBusinessDays(receivedAt, days, holidays);

/** True once the whole due date has passed with no reply. Pass `now` so tests do not depend on the clock. */
function isOverdue(receivedAt, now = new Date(), options = {}) {
  return startOfDay(now).getTime() > dueDate(receivedAt, options).getTime();
}

module.exports = { isBusinessDay, addBusinessDays, dueDate, isOverdue, dayKey };
