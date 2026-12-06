// Supabase connection: accounts, cloud save, leaderboard, live matches, shared content.
// Without keys (or offline) the app still works as a guest — nothing here is required to play.
import { store } from './store.js';
import { ENV } from './env.js';
import { SERVER_KEYS } from './progress.js';

let client = null, user = null, recoveryPending = false, recoveryCb = null, signedCb = null;
/** Called when someone signs in (or is already signed in at start-up). */
export const onSignedIn = (f) => { signedCb = f; };
const mock = () => (typeof window !== 'undefined' ? window.__fwMock : null); // test hook
export const cloudEnabled = () => !!mock() || !!(ENV.SUPABASE_URL && ENV.SUPABASE_ANON_KEY);
export const currentUser = () => (mock() ? mock().user : user);
export const online = () => !!client || !!mock();

export async function initCloud() {
  store.hook = { active: () => !!currentUser(), flush };
  store.inGame = () => location.hash.startsWith('#/game');
  window.addEventListener('hashchange', () => { if (!store.inGame() && deferred) { store.applyServer(deferred); deferred = null; } });
  window.addEventListener('online', () => flush());
  if (mock()) { if (mock().recovery) { recoveryPending = true; recoveryCb?.(); } await syncProgress(); return true; }
  if (!cloudEnabled()) return false;
  try {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
    client = createClient(ENV.SUPABASE_URL, ENV.SUPABASE_ANON_KEY);
    const { data } = await client.auth.getSession();
    user = data.session?.user || null;
    client.auth.onAuthStateChange((ev, session) => { user = session?.user || null; if (ev === 'PASSWORD_RECOVERY') { recoveryPending = true; recoveryCb?.(); } if (ev === 'SIGNED_IN' && user) setTimeout(() => signedCb?.(), 800); });
    if (user) { await pull(); await syncProgress(); setTimeout(() => signedCb?.(), 300); }
    let t; store.onChange(() => { clearTimeout(t); t = setTimeout(push, 2500); });
    return true;
  } catch (e) { console.warn('Supabase unavailable', e); client = null; return false; }
}

/** Turns Supabase's technical messages into something a player understands. */
export function friendlyAuthError(e) {
  const m = String(e?.message || e || '').toLowerCase();
  if (m.includes('invalid login')) return 'Wrong email or password. Try again, or tap “Forgot password?”.';
  if (m.includes('email not confirmed')) return 'Please confirm your email first — check your inbox (and spam) for our message.';
  if (m.includes('already registered') || m.includes('already exists')) return 'This email already has an account. Tap “Sign in” instead.';
  if (m.includes('password') && (m.includes('least') || m.includes('weak') || m.includes('short'))) return 'Choose a stronger password (at least 6 characters).';
  if (m.includes('valid email') || m.includes('invalid email') || m.includes('unable to validate email')) return 'That email address doesn’t look right.';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('seconds')) return 'Too many tries. Please wait a minute and try again.';
  if (m.includes('fetch') || m.includes('network') || m.includes('failed to')) return 'No connection. Check your internet and try again.';
  return e?.message || 'Something went wrong. Please try again.';
}
/** Email the player last used on this device, so sign-in is one tap. */
export const rememberedEmail = () => { try { return localStorage.getItem('fw.lastEmail') || ''; } catch { return ''; } };
export const rememberEmail = (v) => { try { v ? localStorage.setItem('fw.lastEmail', v) : localStorage.removeItem('fw.lastEmail'); } catch { /* private mode */ } };
/** Sends the "reset your password" email. The link brings the player back here to choose a new one. */
export async function requestReset(email) {
  if (mock()?.requestReset) return mock().requestReset(email);
  if (!client) throw new Error('No connection');
  const { error } = await client.auth.resetPasswordForEmail(String(email || '').trim(), { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}
/** Called after the player opens the reset link and types a new password. */
export async function setNewPassword(password) {
  if (mock()?.setNewPassword) return mock().setNewPassword(password);
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
  recoveryPending = false;
}
/** Registers what to show when the app is opened from a password-reset link. */
export function onRecovery(cb) { recoveryCb = cb; if (recoveryPending) cb(); }

export async function signUp(email, password, name) {
  const { data, error } = await client.auth.signUp({ email, password, options: { data: { name } } });
  if (error) throw error;
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('already registered');
  user = data.user;
  if (!data.session) { user = null; return { confirm: true }; } // project requires email confirmation
  if (name) store.d.name = name;
  store.save(); await push(); await syncProgress(); return { user };
}
export async function signIn(email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  user = data.user; await pull(); await syncProgress(); return user;
}
/** Permanently deletes the account and its data on the server, then clears this device. */
export async function deleteAccount() {
  if (mock()?.deleteAccount) { await mock().deleteAccount(); }
  else {
    const { data, error } = await client.functions.invoke('fw-api', { body: { op: 'delete_account', confirm: 'DELETE' } });
    if (error || !data?.deleted) throw new Error('Could not delete your account. Check your connection and try again.');
  }
  try { await client?.auth.signOut(); } catch {}
  user = null; store.d.pendingOps = []; store.d.activeOnline = null; store.save();
}
export async function signOut() { await client?.auth.signOut(); user = null; store.d.pendingOps = []; store.save(); }

// Cosmetic profile data (name, settings, admin edits) is saved by the app. Everything that counts
// (XP, coins, streaks, progress) is written only by the server — see supabase/functions/fw-api.
export async function push() {
  if (!client || !user) return;
  const d = store.d;
  const save = { ...d };
  [...SERVER_KEYS, 'active', 'activeOnline', 'pendingOps', 'dirty'].forEach((k) => delete save[k]);
  await client.from('profiles').update({ name: d.name, save }).eq('id', user.id);
}
export async function pull() {
  if (!client || !user) return;
  const { data } = await client.from('profiles').select('save').eq('id', user.id).maybeSingle();
  if (data?.save && Object.keys(data.save).length) {
    const keep = { ...store.serverState(), active: store.d.active, activeOnline: store.d.activeOnline, pendingOps: store.d.pendingOps };
    store.replace({ ...data.save, ...keep });
  }
}

// ---- server-confirmed progress
let flushing = false, deferred = null, retryTimer = null;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
async function callOp(body) {
  const m = mock(); if (m?.op) return m.op(body);
  const { data, error } = await client.functions.invoke('fw-api', { body });
  if (error) { const e = new Error(error.message); e.status = error.context?.status || 0; throw e; }
  return data;
}
const settle = (game, force) => {
  if (!game) return;
  if (!force && store.inGame?.()) { deferred = game; return; } // never change coins in the middle of a match
  deferred = null; store.applyServer(game);
};
/** Send queued actions (check-in, shop, match results) to the server, oldest first. */
export async function flush(force = false) {
  if (flushing || !currentUser()) return;
  flushing = true;
  try {
    while (store.d.pendingOps.length) {
      const op = store.d.pendingOps[0];
      if (!op.id) { op.id = uid(); store.save(); }
      try {
        const res = await callOp(op);
        store.d.pendingOps.shift();
        if (op.op === 'result' && res.summary) store.lastServerSummary = res.summary;
        if (res.challenge) store.lastChallenge = res.challenge;
        if (!store.d.pendingOps.length) settle(res.game, force);
        else store.save();
      } catch (e) {
        if (e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 425 && e.status !== 429) {
          store.d.pendingOps.shift(); store.save(); // rejected: the server's numbers win
          console.warn('server rejected', op.op, e.message);
          await syncProgress(true);
        } else break; // offline — keep it queued and try again later
      }
    }
  } finally {
    flushing = false;
    clearTimeout(retryTimer);
    if (store.d.pendingOps.length) retryTimer = setTimeout(() => flush(force), 4000); // offline or too early: try again
  }
}
/** Pull the server's authoritative numbers (first sign-in also offers the guest progress once, capped). */
export async function syncProgress(force = false) {
  if (!currentUser()) return;
  try {
    await flush(force);
    if (store.d.pendingOps.length) return;
    const res = await callOp({ op: 'sync', local: store.serverState() });
    settle(res.game, force);
  } catch (e) { console.warn('sync failed', e); }
}

// ---- data API used by the game (replaceable in tests via window.__fwMock)
export const api = {
  // ---- Phase 3: leagues, groups, challenges, community goal (answers come from the server)
  league() { return callOp({ op: 'league' }); },
  async claimCommunity(week) { const res = await callOp({ op: 'claimCommunity', week, id: uid() }); settle(res.game, true); return res.summary; },
  async community(week) { const { data } = await client.rpc('get_community', { p_week: week }); return Number(data) || 0; },
  async myGroups() { const { data, error } = await client.rpc('my_groups'); if (error) throw error; return data || []; },
  async createGroup(name) { const { data, error } = await client.rpc('create_group', { p_name: name }); if (error) throw error; return data?.[0]; },
  async joinGroup(code) { const { data, error } = await client.rpc('join_group', { p_code: code }); if (error) throw error; return data?.[0]; },
  async leaveGroup(id) { const { error } = await client.rpc('leave_group', { p_id: id }); if (error) throw error; },
  async groupBoard(id, week) { const { data, error } = await client.rpc('group_board', { p_id: id, p_week: week }); if (error) throw error; return data || []; },
  async getChallenge(id) { const { data, error } = await client.rpc('get_challenge', { p_id: id }); if (error) throw error; return data?.[0] || null; },
  async myChallenges() { const { data, error } = await client.rpc('my_challenges'); if (error) throw error; return data || []; },
  async churchBoard(week) { const { data, error } = await client.rpc('church_board', { p_week: week }); if (error) throw error; return data || []; },
  async inviteInfo() { return callOp({ op: 'invite_info' }); },
  async redeemInvite(code) { const res = await callOp({ op: 'redeem_invite', code }); settle(res.game, true); return res; },
  logEvent(kind, data) { if (!client) return; try { client.rpc('log_event', { p_kind: kind, p_data: data || null }).then(() => {}, () => {}); } catch { /* ignore */ } },
  async sendFeedback(kind, message, ctx) { if (!client) throw new Error('offline'); const { error } = await client.rpc('send_feedback', { p_kind: kind, p_message: message, p_ctx: ctx || null }); if (error) throw error; },
  async registerPush(token, platform) { if (client && user) await client.rpc('register_push', { p_token: token, p_platform: platform }); },
  async leaderboard() { if (!client) return []; const { data } = await client.rpc('get_leaderboard'); return data || []; },
  async matchmake(spec, state, name) {
    const { data, error } = await client.rpc('matchmake', { p_spec: spec, p_state: state, p_name: name });
    if (error) throw error; return data;
  },
  async fetchMatch(id) {
    const { data, error } = await client.from('matches').select('*').eq('id', id).maybeSingle();
    if (error) throw error; return data;
  },
  async pushMatch(id, patch) {
    const { error } = await client.from('matches').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  },
  /** Live updates of a match row. Returns {stop}. onStatus gets true when the realtime channel is connected. */
  subscribeMatch(id, onRow, onStatus, onReact) {
    if (!client) return { stop() {}, react() {} };
    const ch = client.channel('match-' + id)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'matches', filter: `id=eq.${id}` }, (p) => onRow(p.new))
      .on('broadcast', { event: 'react' }, (p) => onReact?.(p.payload))
      .subscribe((status) => onStatus?.(status === 'SUBSCRIBED'));
    return { stop() { client.removeChannel(ch); }, react(key) { try { ch.send({ type: 'broadcast', event: 'react', payload: { k: key } }); } catch { /* offline */ } } };
  },
  async cancelMatch(id) { await client.from('matches').update({ status: 'cancelled' }).eq('id', id).eq('status', 'waiting'); },
  async loadContent() {
    if (!client) return null;
    const { data } = await client.from('app_content').select('data').eq('id', 1).maybeSingle();
    return data?.data || null;
  },
  async publishContent(content) {
    const { error } = await client.from('app_content').update({ data: content, updated_at: new Date().toISOString() }).eq('id', 1);
    if (error) throw error;
  },
  async isAdmin() {
    if (!client || !user) return false;
    const { data } = await client.from('profiles').select('is_admin').eq('id', user.id).maybeSingle();
    return !!data?.is_admin;
  },
};
export const A = new Proxy(api, { get: (t, k) => (mock() && mock()[k]) || t[k] });
export const leaderboard = () => A.leaderboard();

/** After a challenge game: make sure the result reached the server, then return the challenge answer ({id, ...}). */
export async function challengeAnswer() {
  store.lastChallenge = null;
  for (let i = 0; i < 8 && !store.lastChallenge; i++) { await flush(true); if (store.lastChallenge) break; await new Promise((r) => setTimeout(r, 700)); }
  return store.lastChallenge;
}
