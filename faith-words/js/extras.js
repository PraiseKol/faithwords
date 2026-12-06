// Player-facing extras: profile card & avatars, invites, church ranking, feedback, welcome-back gift, accessibility, push registration.
import { h, modal, toast, confetti } from './ui.js';
import { store, todayStr } from './store.js';
import { A, currentUser } from './cloud.js';
import { sfx } from './audio.js';
import { COSMETICS, available, avatarOf } from './cosmetics.js';
import { BADGES, earnedBadges, wornTitle } from './achievements.js';
import { shareOut } from './share.js';
import { verseOfDay, localDate } from './reminders.js';
import { sendFeedback, track } from './telemetry.js';
import { weekKey } from './progress.js';

export const SITE = 'https://faithwords.vercel.app/';

// ---- accessibility: text size, colour-blind-safe colours, calmer motion
export function applyA11y() {
  const s = store.d.settings, el = document.documentElement;
  el.dataset.text = s.textSize || 'm'; el.dataset.cb = s.cb ? '1' : '0'; el.dataset.motion = s.reduceMotion ? 'off' : 'on';
}

// ---- welcome back gift (away more than 3 days)
export function checkComeback(done) {
  const r = store.claimComeback();
  if (!r) return false;
  sfx('coin'); confetti(); track('comeback', { gap: r.gap });
  const v = verseOfDay(localDate());
  const m = modal(h('div', { class: 'result' }, h('div', { class: 'res-emoji pop' }, '🕊️'), h('h2', {}, 'Welcome back!'),
    h('p', { class: 'muted' }, `It has been ${r.gap} days — we are glad you are here.`),
    h('div', { class: 'res-rows' }, h('div', { class: 'res-row gold' }, h('span', {}, 'Welcome-back gift'), h('b', {}, '+' + r.coins + ' 🪙')), h('div', { class: 'res-row' }, h('span', {}, 'Bonus'), h('b', {}, '💡 +' + r.hint + ' Hint'))),
    h('p', { class: 'verse' }, `“${v.text}” — ${v.ref}`),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn', id: 'comeback-ok', onclick: () => { m.close(); done?.(); } }, 'Amen'))), { dismiss: false, cls: 'sheet' });
  return true;
}

// ---- feedback / report a clue
export function feedbackModal(kind = 'feedback', ctx = {}) {
  let k = kind;
  const ta = h('textarea', { class: 'fb-ta', id: 'fb-text', maxlength: 600, placeholder: kind === 'clue' ? 'What is wrong with this clue? (e.g. the answer is wrong, a typo, unclear)' : 'Tell us what you like, what is confusing or what is broken…' });
  const msg = h('small', { class: 'muted' }, '');
  const kindRow = kind === 'clue' ? h('p', { class: 'muted' }, ctx.clue ? `Clue: “${ctx.clue}”` : '') : h('div', { class: 'seg' }, [['feedback', 'Idea'], ['bug', 'Problem']].map(([v, t]) => h('button', { class: v === k ? 'on' : '', onclick: (e) => { k = v; e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); } }, t)));
  const go = h('button', { class: 'btn', id: 'fb-send', onclick: async () => {
    const text = ta.value.trim(); if (text.length < 3) { msg.textContent = 'Please write a few words.'; return; }
    go.disabled = true; msg.textContent = 'Sending…';
    try { await sendFeedback(k, text, { ...ctx, route: location.hash, lv: store.level().level }); m.close(); toast('Thank you — we read every message 🙏'); }
    catch { go.disabled = false; msg.textContent = 'Could not send. Check your connection and try again.'; }
  } }, 'Send');
  const m = modal(h('div', {}, h('h3', {}, kind === 'clue' ? '🚩 Report a clue' : '💬 Send feedback'), kindRow, ta, msg, h('div', { class: 'btn-row' }, go, h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Cancel'))), { cls: 'sheet' });
}

// ---- profile card & avatars
const AVATARS = () => COSMETICS.filter((c) => c.slot === 'avatar');
export function profileText() {
  const d = store.d, lv = store.level(), t = wornTitle(d);
  return `${avatarOf(d)} ${d.name}${t ? ' · ' + t : ''}\nLevel ${lv.level} · ${d.stats.wins} wins · ${d.checkin.streak || 0}-day streak · ${Object.keys(d.album || {}).length} verses\nPlay Faith Words: ${SITE}`;
}
async function profileImage() {
  const d = store.d, lv = store.level(), c = document.createElement('canvas'); c.width = 900; c.height = 500; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 900, 500); g.addColorStop(0, '#2a63d6'); g.addColorStop(1, '#071436'); x.fillStyle = g; x.fillRect(0, 0, 900, 500);
  x.fillStyle = 'rgba(255,255,255,.14)'; x.beginPath(); x.arc(170, 250, 120, 0, 7); x.fill();
  x.textAlign = 'center'; x.font = '120px "Noto Color Emoji", sans-serif'; x.fillText(avatarOf(d), 170, 290);
  x.textAlign = 'left'; x.fillStyle = '#fff'; x.font = '800 54px Nunito, sans-serif'; x.fillText(d.name.slice(0, 16), 330, 170);
  x.fillStyle = '#ffc83d'; x.font = '800 34px Nunito, sans-serif'; x.fillText(`Level ${lv.level}${wornTitle(d) ? ' · ' + wornTitle(d) : ''}`, 330, 225);
  x.fillStyle = '#dbe7ff'; x.font = '700 30px Nunito, sans-serif'; x.fillText(`${d.stats.wins} wins · ${d.checkin.streak || 0}-day streak`, 330, 285); x.fillText(`${Object.keys(d.album || {}).length} verses collected`, 330, 330);
  x.fillStyle = '#fff'; x.font = '800 30px Nunito, sans-serif'; x.fillText('Faith Words · faithwords.vercel.app', 60, 450);
  return new Promise((r) => c.toBlob(r, 'image/png'));
}
export async function shareProfile() {
  try {
    const blob = await profileImage(), file = new File([blob], 'faith-words-profile.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: profileText() }); return; }
  } catch (e) { if (e?.name === 'AbortError') return; }
  shareOut(profileText());
}
export function profileModal(onChange) {
  const d = store.d, lv = store.level(), body = h('div', { class: 'pcard' });
  const m = modal(body, { cls: 'sheet' });
  const draw = (picking) => {
    body.innerHTML = '';
    if (picking) {
      body.append(h('h3', {}, 'Choose your avatar'), h('div', { class: 'av-grid' }, AVATARS().map((c) => {
        const have = available(d, c), on = d.cosmetics.avatar === c.id;
        return h('button', { class: 'av-opt' + (on ? ' on' : '') + (have ? '' : ' lock'), 'data-av': c.id, onclick: () => {
          if (have) { if (store.equipCosmetic(c.id)) { onChange?.(); draw(false); } }
          else if (c.badge) toast('Unlocked by a badge — see Titles & badges');
          else if (store.buyCosmetic(c.id)) { sfx('coin'); store.equipCosmetic(c.id); toast(c.name + ' unlocked'); onChange?.(); draw(false); } else toast('Not enough coins');
        } }, c.em, h('small', {}, on ? 'In use' : have ? c.name : c.badge ? '🔒 Badge' : c.price + ' 🪙'));
      })), h('button', { class: 'btn ghost', onclick: () => draw(false) }, 'Back'));
      return;
    }
    const earned = earnedBadges(d);
    body.append(h('button', { class: 'big-av', id: 'big-av', 'aria-label': 'Change avatar', onclick: () => draw(true) }, avatarOf(d)), h('small', { class: 'muted' }, 'Tap to change'),
      h('h3', {}, d.name), wornTitle(d) ? h('div', { class: 'p-title' }, wornTitle(d)) : null,
      h('div', { class: 'p-stats' }, h('div', {}, h('b', {}, lv.level), h('small', {}, 'Level')), h('div', {}, h('b', {}, d.stats.wins), h('small', {}, 'Wins')), h('div', {}, h('b', {}, d.checkin.streak || 0), h('small', {}, 'Day streak')), h('div', {}, h('b', {}, Object.keys(d.album || {}).length), h('small', {}, 'Verses'))),
      h('div', { class: 'p-badges', title: 'Badges' }, earned.length ? BADGES.filter((b) => earned.includes(b.id)).map((b) => h('span', { title: b.name }, b.icon)) : h('small', { class: 'muted' }, 'Earn badges by playing')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', id: 'share-profile', onclick: shareProfile }, 'Share my profile'), h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Close')));
  };
  draw(false);
}

// ---- invites
const INV_KEY = 'fw.invite';
export function captureInvite() {
  try {
    const q = new URLSearchParams(location.search).get('invite');
    if (q && /^[A-Za-z0-9]{5,10}$/.test(q)) { localStorage.setItem(INV_KEY, q.toUpperCase()); history.replaceState(null, '', location.pathname + location.hash); }
  } catch { /* private mode */ }
}
/** After sign-in: if this device arrived through a friend's link, claim the reward once. */
export async function maybeRedeemInvite(onDone) {
  let code = ''; try { code = localStorage.getItem(INV_KEY) || ''; } catch { return; }
  if (!code || !currentUser()) return;
  try { const r = await A.redeemInvite(code); localStorage.removeItem(INV_KEY); sfx('coin'); toast(`Invite accepted — +${r.coins} 🪙`); track('invite_redeemed'); onDone?.(); }
  catch (e) { if (/already|limit|own code|new players|find that/i.test(String(e.message))) try { localStorage.removeItem(INV_KEY); } catch { /* ignore */ } }
}
export function inviteCard() {
  const box = h('div', { class: 'card', id: 'invite-card' }, h('b', {}, '🎁 Invite friends'), h('small', { class: 'muted' }, 'Loading…'));
  const fill = async () => {
    if (!currentUser()) { box.innerHTML = ''; box.append(h('b', {}, '🎁 Invite friends'), h('small', { class: 'muted' }, 'Sign in to get your personal invite link. You and your friend each get coins when they join.')); return; }
    try {
      const info = await A.inviteInfo(); box.innerHTML = '';
      const link = `${SITE}?invite=${info.code}`, text = `Come play Faith Words with me — Bible crosswords you can duel! Use my link and we both get ${info.coins} coins: ${link}`;
      box.append(h('b', {}, '🎁 Invite friends'), h('small', { class: 'muted' }, `You and your friend each get ${info.coins} 🪙 when they join with your link or code.`),
        h('div', { class: 'invite-code', id: 'invite-code' }, info.code), h('small', { class: 'muted' }, `${info.count}/${info.cap} friends joined`),
        h('button', { class: 'btn', id: 'invite-share', onclick: () => shareOut(text) }, 'Share my invite'));
      if (!info.redeemed && (store.d.stats.games || 0) <= 5) {
        const inp = h('input', { id: 'invite-in', placeholder: 'Have a friend’s code?', maxlength: 10, autocapitalize: 'characters' }), msg = h('small', { class: 'muted' });
        box.append(h('div', { class: 'row-between' }, inp, h('button', { class: 'btn ghost sm', id: 'invite-go', onclick: async () => {
          try { msg.textContent = ''; const r = await A.redeemInvite(inp.value.trim()); toast(`Invite accepted — +${r.coins} 🪙`); sfx('coin'); fill(); } catch (e) { msg.textContent = e.message || 'Could not use that code'; } } }, 'Use')), msg);
      }
    } catch { box.innerHTML = ''; box.append(h('b', {}, '🎁 Invite friends'), h('small', { class: 'muted' }, 'Could not reach the server. Try again later.')); }
  };
  fill(); return box;
}

// ---- church vs church weekly ranking
export function churchCard(alive = () => true) {
  const box = h('div', { class: 'card', id: 'church-card' }, h('b', {}, '⛪ Church vs church'), h('small', { class: 'muted' }, 'Loading…'));
  (async () => {
    let rows = []; try { rows = await A.churchBoard(weekKey(todayStr())); } catch { /* offline */ }
    if (!alive()) return; box.innerHTML = '';
    box.append(h('b', {}, '⛪ Church vs church'), h('small', { class: 'muted' }, 'This week’s ranking: the top 10 players of each group, added together. Join or create a group above to take part.'));
    if (!rows.length) box.append(h('small', { class: 'muted' }, 'No groups on the board yet — be the first!'));
    rows.slice(0, 10).forEach((r, i) => box.append(h('div', { class: 'church-row' + (r.mine ? ' me' : '') }, h('span', { class: 'tg-rank' }, i + 1), h('span', { class: 'tg-main' }, r.name, h('small', { class: 'muted' }, ` · ${r.members} member${r.members == 1 ? '' : 's'}`)), h('b', {}, r.week_xp + ' XP'))));
  })();
  return box;
}

// ---- mobile push (duel "your turn" alerts need a Firebase key; see docs/PUSH.md). Safe no-op on the web.
export async function registerPush() {
  const PN = globalThis.Capacitor?.Plugins?.PushNotifications; if (!PN || !currentUser()) return;
  try {
    let p = await PN.checkPermissions(); if (p.receive !== 'granted') p = await PN.requestPermissions(); if (p.receive !== 'granted') return;
    PN.addListener('registration', (t) => A.registerPush(t.value, globalThis.Capacitor?.getPlatform?.() || 'unknown'));
    await PN.register();
  } catch { /* push not set up */ }
}
