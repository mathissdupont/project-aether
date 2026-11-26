import type { ClockDto } from './index';
export const WORLD_SPEED = 4;
export const TICK_MS = 15 * 60 * 1000;
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Aether takvimi: 365 gün, artık yıl yok. UTC farkları; istemci komut zamanı belirleyemez. */
export function calendar(gameSeconds: number) {
  const seconds = Math.max(0, Math.floor(gameSeconds));
  const totalDays = Math.floor(seconds / 86400);
  let remaining = totalDays % 365;
  let month = 0;
  while (remaining >= MONTH_DAYS[month]) { remaining -= MONTH_DAYS[month]; month++; }
  return { year: Math.floor(totalDays / 365) + 1, month: month + 1, day: remaining + 1, hour: Math.floor(seconds / 3600) % 24, minute: Math.floor(seconds / 60) % 60 };
}
export function worldClock(realEpoch: Date, now: Date, speed = WORLD_SPEED): ClockDto {
  const gameSeconds = Math.max(0, Math.floor((now.getTime() - realEpoch.getTime()) * speed / 1000));
  return { serverNow: now.toISOString(), realEpoch: realEpoch.toISOString(), speed, gameSeconds, ...calendar(gameSeconds) };
}
export function formatCalendar(gameSeconds: number) {
  const date = calendar(gameSeconds);
  const months = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
  return `${date.day} ${months[date.month - 1]} ${date.year} · ${String(date.hour).padStart(2, '0')}:${String(date.minute).padStart(2, '0')}`;
}
