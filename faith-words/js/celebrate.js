// Moments that make a win, a level or a streak feel big: level-up screen, streak milestones, chest opening,
// the "found an opponent" intro and the close-call finish. Everything is a short full-screen overlay that can be tapped away.
import { h, confetti, bigConfetti } from './ui.js';
import { sfx } from './audio.js';
import { COSMETICS } from './cosmetics.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const AV = COSMETICS.filter((c) => c.slot === 'avatar').map((c) => c.em);
/** A steady avatar for someone we only know by name (opponents), so the same name always shows the same picture. */
export function avatarForName(name = '') { let n = 0; for (const ch of String(name)) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return AV[n % 6]; }

function overlay(cls, ...kids) {
  const el = h('div', { class: 'fx ' + cls, role: 'dialog', 'aria-live': 'polite' }, ...kids);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 260); };
  return { el, close };
}
/** Resolves when the player taps (or after `auto` ms if given). */
function tapAway(o, auto = 0) {
  return new Promise((res) => {
    let done = false; const end = () => { if (done) return; done = true; o.close(); res(); };
    o.el.addEventListener('click', end); if (auto) setTimeout(end, auto);
  });
}

export async function levelUp(level) {
  sfx('levelup'); bigConfetti();
  const o = overlay('lvlup', h('div', { class: 'fx-ring' }, h('small', {}, 'LEVEL'), h('b', {}, level)), h('h2', {}, 'Level up!'),
    h('p', {}, level % 5 === 0 ? 'A milestone level — well done, faithful servant!' : 'Keep growing in the Word.'), h('small', { class: 'fx-tap' }, 'Tap to continue'));
  await tapAway(o, 6000);
}
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];
export async function streakMilestone(days) {
  sfx('bonus'); bigConfetti();
  const o = overlay('streak', h('div', { class: 'fx-flame' }, '🔥'), h('b', { class: 'fx-big' }, days), h('h2', {}, days === 1 ? 'day' : 'days in a row!'),
    h('p', {}, days >= 100 ? 'A hundred days of showing up. Steadfast!' : days >= 30 ? 'A whole month. Your faithfulness shows.' : 'You are building a lasting habit.'), h('small', { class: 'fx-tap' }, 'Tap to continue'));
  await tapAway(o, 6000);
}
/** The chest shakes, bursts open, then shows the prize. */
export async function chestReveal(prize) {
  const chest = h('div', { class: 'fx-chest' }, '🎁');
  const o = overlay('chest', chest, h('small', { class: 'fx-tap' }, 'Opening…'));
  sfx('chest'); await sleep(950);
  chest.classList.add('pop'); confetti(); bigConfetti();
  o.el.append(h('div', { class: 'fx-prize' }, ...prize));
  o.el.querySelector('.fx-tap').textContent = 'Tap to continue';
  await tapAway(o, 7000);
}
/** "Found an opponent": two avatars slide in with a VS between them. */
export async function vsIntro(me, opp) {
  sfx('found');
  const side = (p, cls) => h('div', { class: 'fx-player ' + cls }, h('div', { class: 'fx-av' }, p.avatar), h('b', {}, p.name), h('small', {}, p.sub || ''));
  const o = overlay('vs', h('small', { class: 'fx-tag' }, 'Opponent found!'), h('div', { class: 'fx-vs' }, side(me, 'l'), h('span', { class: 'fx-v' }, 'VS'), side(opp, 'r')));
  await tapAway(o, 2100);
}
/** The last word of a tight game: the room dims, the score hangs for a moment, then the result opens. */
export async function closeCall(you, opp) {
  document.body.classList.add('slowmo'); sfx('heart'); await sleep(450); sfx('heart');
  const o = overlay('close', h('small', { class: 'fx-tag' }, you === opp ? 'All square…' : 'Close call!'), h('div', { class: 'fx-score' }, h('b', {}, you), ' – ', h('b', {}, opp)));
  await sleep(1700); o.close(); document.body.classList.remove('slowmo');
}
/** A short pulse at the start of the last turn(s) of a match. */
export function finalTurnBanner() {
  sfx('heart'); const o = overlay('final', h('b', {}, 'Final turn!'), h('small', {}, 'Every tile counts'));
  setTimeout(o.close, 1300);
}
