// Anonymous usage and crash reports, so we can see where players get stuck. No names, emails or answers are sent:
// only event names, screen names, puzzle ids and short error messages. Failures here never affect the game.
import { A, currentUser } from './cloud.js';

const SESSION = Math.random().toString(36).slice(2, 8);
let sent = 0;
const MAX_PER_SESSION = 120;
export function track(kind, data = {}) {
  try {
    if (sent >= MAX_PER_SESSION) return; sent++;
    A.logEvent?.(String(kind).slice(0, 40), { s: SESSION, ...data });
  } catch { /* never block the game */ }
}
let installed = false;
export function installCrashReports() {
  if (installed) return; installed = true;
  const rep = (type, msg, where) => { if (!/ResizeObserver|Script error/i.test(msg)) track('crash', { type, msg: String(msg).slice(0, 200), where: String(where || '').slice(0, 120), route: location.hash }); };
  addEventListener('error', (e) => rep('error', e.message, e.filename ? e.filename.split('/').pop() + ':' + e.lineno : ''));
  addEventListener('unhandledrejection', (e) => rep('promise', e.reason?.message || e.reason, ''));
}
/** Feedback or "this clue is wrong". Needs a connection; the caller shows the result. */
export async function sendFeedback(kind, message, ctx = {}) {
  await A.sendFeedback(kind, message, { ...ctx, user: !!currentUser(), ua: navigator.userAgent.slice(0, 80) });
}
