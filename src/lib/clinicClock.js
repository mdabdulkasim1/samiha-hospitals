'use strict';
/**
 * The clinic's own clock.
 *
 * Two kinds of time meet in this system and they are not the same kind.
 *
 *   - A timestamp the database writes — `datetime('now')`, so `arrived_at`,
 *     `called_at`, `created_at` — is UTC. The browser reads those back as
 *     UTC and shows them in whatever zone the person is sitting in, which
 *     at a counter in Melapalayam is IST. That works and should stay.
 *
 *   - A time somebody typed is wall clock. A doctor's visiting hours of
 *     18:00, an appointment slot of 10:15 — six in the evening and a
 *     quarter past ten in the morning, in Melapalayam. There is no timezone
 *     in those strings because there was none in the person's head.
 *
 * Comparing the two needs the clinic's zone said out loud, which is what
 * this file is. Without it a server running on UTC — which is what a cloud
 * host gives you unless it is told otherwise — decides that the evening
 * clinic starts at half past eleven at night and that a ten o'clock
 * appointment is not due until half past three. The queue would then hold
 * every booked patient back all morning and let the walk-ins past them,
 * which is precisely the thing it exists to prevent.
 *
 * Set CLINIC_TZ to move the clinic. India has no daylight saving, so the
 * offset is fixed and the arithmetic below is exact; it stays correct for a
 * zone that does shift, to within the hour of the shift itself.
 */
const TZ = process.env.CLINIC_TZ || 'Asia/Kolkata';

/** A Date, or a database stamp, as a Date in the clinic's timezone (+05:30). */
function asDate(value) {
  if (value instanceof Date) return value;
  const s = String(value || '').trim();
  if (!s) return new Date();
  if (s.includes('T') && (s.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(s))) {
    return new Date(s);
  }
  // Bare datetime string from MySQL/app (e.g. 'YYYY-MM-DD HH:MM:SS' or 'YYYY-MM-DD')
  if (/^\d{4}-\d{2}-\d{2}(\s+\d{2}:\d{2}(:\d{2})?)?$/.test(s)) {
    const iso = s.includes(' ') ? s.replace(' ', 'T') : `${s}T00:00:00`;
    return new Date(`${iso}+05:30`);
  }
  return new Date(s);
}

/** What the clinic's wall clock reads at that moment: 'YYYY-MM-DD HH:MM:SS'. */
function wallAt(value = new Date()) {
  return asDate(value).toLocaleString('sv-SE', { timeZone: TZ });
}

/** The clinic's date, 'YYYY-MM-DD'. */
const dateKey = (value = new Date()) => wallAt(value).slice(0, 10);

/** The clinic's time of day, 'HH:MM'. */
const clockHHMM = (value = new Date()) => wallAt(value).slice(11, 16);

/** Minutes since midnight on the clinic's clock. */
function minutesOfDay(value = new Date()) {
  const [h, m] = clockHHMM(value).split(':').map(Number);
  return (h * 60) + m;
}

/** A stamp the database wrote (in IST), as milliseconds. */
const fromStamp = (value) => (value ? asDate(value).getTime() : null);

/**
 * A wall-clock string somebody typed (e.g. '2026-03-10 10:15:00'), as milliseconds.
 */
function fromWall(value) {
  if (!value) return null;
  return asDate(value).getTime();
}

module.exports = { TZ, asDate, wallAt, dateKey, clockHHMM, minutesOfDay, fromStamp, fromWall };
