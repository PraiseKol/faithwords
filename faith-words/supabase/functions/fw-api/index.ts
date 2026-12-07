// Faith Words server: the only place XP, coins, streaks, progress, leagues and challenges are decided.
// The game rules are the same files the app uses (faith-words/js/*.js). Deployed version imports them pinned
// to a commit; to update, change the SHA in the four import lines below and redeploy.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleOp, HttpError, publicColumns } from 'https://raw.githubusercontent.com/PraiseKol/faithwords/aa398da91589c47bdc5c004de7379a584f50f554/faith-words/js/serverlogic.js';
import { weekKey } from 'https://raw.githubusercontent.com/PraiseKol/faithwords/aa398da91589c47bdc5c004de7379a584f50f554/faith-words/js/progress.js';
import { standings, lastWeekResult, pickBucket, weekProgress, weekEnd, TIERS, SIZE } from 'https://raw.githubusercontent.com/PraiseKol/faithwords/aa398da91589c47bdc5c004de7379a584f50f554/faith-words/js/leagues.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const CODE = 'abcdefghjkmnpqrstuvwxyz23456789';
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE[b % CODE.length]).join('');

// ---- weekly league: lazily joins you to this week's group and settles last week's result
async function realPlayers(admin: any, week: string, tier: number, bucket: number) {
  const { data: ents } = await admin.from('league_entries').select('user_id, xp').eq('week', week).eq('tier', tier).eq('bucket', bucket);
  const ids = (ents || []).map((e: any) => e.user_id);
  const { data: profs } = ids.length ? await admin.from('profiles').select('id, name, title').in('id', ids) : { data: [] };
  const by = new Map((profs || []).map((p: any) => [p.id, p]));
  return (ents || []).map((e: any) => ({ id: e.user_id, name: (by.get(e.user_id) as any)?.name || 'Believer', title: (by.get(e.user_id) as any)?.title || '', xp: e.xp }));
}
async function leagueOp(admin: any, uid: string, now: number) {
  const week = weekKey(isoDay(now));
  const { data: prof } = await admin.from('profiles').select('game, league').eq('id', uid).maybeSingle();
  if (!prof) throw new HttpError(404, 'no profile');
  let L = prof.league || {};
  const myXp = prof.game?.weekly?.key === week ? prof.game.weekly.xp : 0;
  if (L.week !== week) {
    let tier = L.tier || 1, last = L.last || null;
    if (L.week) {
      const real = await realPlayers(admin, L.week, L.tier, L.bucket);
      last = lastWeekResult({ week: L.week, tier: L.tier, bucket: L.bucket, real, uid });
      tier = last.next;
    }
    const { data: rows } = await admin.from('league_entries').select('bucket').eq('week', week).eq('tier', tier);
    const counts: Record<number, number> = {};
    (rows || []).forEach((r: any) => { counts[r.bucket] = (counts[r.bucket] || 0) + 1; });
    const bucket = pickBucket(counts);
    await admin.from('league_entries').upsert({ week, user_id: uid, tier, bucket, xp: myXp });
    L = { week, tier, bucket, last };
    await admin.from('profiles').update({ league: L }).eq('id', uid);
  }
  const real = await realPlayers(admin, week, L.tier, L.bucket);
  const rows = standings({ week, tier: L.tier, bucket: L.bucket, real, frac: weekProgress(week, now) });
  return { week, tier: L.tier, tierName: TIERS[L.tier - 1], size: SIZE, endsAt: weekEnd(week), last: L.last || null,
    rows: rows.map((r: any) => ({ rank: r.rank, name: r.name, title: r.title || '', xp: r.xp, me: r.id === uid })) };
}

// ---- invites: a new player who enters a friend's code and the friend each get coins (capped per inviter)
const INVITE_COINS = 50, INVITE_CAP = 25;
const INV_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newInviteCode = () => Array.from(crypto.getRandomValues(new Uint8Array(7)), (b) => INV_CHARS[b % INV_CHARS.length]).join('');
async function addCoins(admin: any, uid: string, n: number) { // compare-and-swap so it never clobbers a parallel save
  for (let i = 0; i < 5; i++) {
    const { data: p } = await admin.from('profiles').select('game, updated_at').eq('id', uid).maybeSingle();
    if (!p?.game?.v) return null;
    const game = { ...p.game, coins: (p.game.coins || 0) + n };
    const { data: ok } = await admin.from('profiles').update({ game, coins: game.coins }).eq('id', uid).eq('updated_at', p.updated_at).select('id');
    if (ok && ok.length) return game;
  }
  return null;
}
async function inviteOp(admin: any, uid: string, op: any) {
  const { data: me } = await admin.from('profiles').select('invite_code, invites_count, invited_by, game').eq('id', uid).maybeSingle();
  if (!me) throw new HttpError(404, 'no profile');
  if (op.op === 'invite_info') {
    let code = me.invite_code;
    for (let i = 0; !code && i < 5; i++) {
      const c = newInviteCode();
      const { error } = await admin.from('profiles').update({ invite_code: c }).eq('id', uid).is('invite_code', null);
      if (!error) code = (await admin.from('profiles').select('invite_code').eq('id', uid).maybeSingle()).data?.invite_code;
    }
    return { code, count: me.invites_count || 0, cap: INVITE_CAP, coins: INVITE_COINS, redeemed: !!me.invited_by };
  }
  const code = String(op.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{5,10}$/.test(code)) throw new HttpError(400, 'That invite code does not look right');
  if (me.invited_by) throw new HttpError(409, 'You already used an invite');
  if (!me.game?.v) throw new HttpError(409, 'Open the game once, then try again');
  if ((me.game.stats?.games || 0) > 5) throw new HttpError(403, 'Invites are for new players');
  const { data: ref } = await admin.from('profiles').select('id, invites_count').eq('invite_code', code).maybeSingle();
  if (!ref) throw new HttpError(404, 'We could not find that invite code');
  if (ref.id === uid) throw new HttpError(400, 'You cannot use your own code');
  if ((ref.invites_count || 0) >= INVITE_CAP) throw new HttpError(409, 'That invite has reached its limit');
  const { data: claimed } = await admin.from('profiles').update({ invited_by: ref.id }).eq('id', uid).is('invited_by', null).select('id');
  if (!(claimed && claimed.length)) throw new HttpError(409, 'You already used an invite');
  await admin.from('profiles').update({ invites_count: (ref.invites_count || 0) + 1 }).eq('id', ref.id);
  const mine = await addCoins(admin, uid, INVITE_COINS);
  await addCoins(admin, ref.id, INVITE_COINS);
  return { game: mine, coins: INVITE_COINS };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
    const { data: auth } = await admin.auth.getUser(token);
    const user = auth?.user;
    if (!user) return json({ error: 'sign in required' }, 401);
    const op = await req.json();
    const now = Date.now();
    if (op.op === 'league') return json(await leagueOp(admin, user.id, now));
    if (op.op === 'invite_info' || op.op === 'redeem_invite') return json(await inviteOp(admin, user.id, op));
    if (op.op === 'delete_account') {
      // Store rule: players can delete their account and data inside the app. Rows tied to the user
      // (profile, groups they own, memberships, league entries, challenges they created, matches they started)
      // are removed by ON DELETE CASCADE; names left behind in other people's rows are blanked first.
      if (op.confirm !== 'DELETE') return json({ error: 'confirmation required' }, 400);
      await admin.from('matches').update({ p2_name: null, p2_title: '' }).eq('p2', user.id);
      await admin.from('challenges').update({ opp_name: null }).eq('opp', user.id);
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) { console.error('delete failed', error); return json({ error: 'could not delete account' }, 500); }
      return json({ deleted: true });
    }

    const ctx = {
      uid: user.id,
      now,
      loadMatch: async (id: string) => (await admin.from('matches').select('*').eq('id', id).maybeSingle()).data,
      loadContent: async () => (await admin.from('app_content').select('data').eq('id', 1).maybeSingle()).data?.data || {},
      loadCustom: async () => (await admin.from('app_content').select('data').eq('id', 1).maybeSingle()).data?.data?.customBank || [],
      loadCommunity: async (week: string) => Number((await admin.from('community').select('words').eq('week', week).maybeSingle()).data?.words || 0),
    };

    for (let attempt = 0; attempt < 4; attempt++) {
      const { data: prof } = await admin.from('profiles').select('name, game, updated_at').eq('id', user.id).maybeSingle();
      if (!prof) return json({ error: 'no profile' }, 404);
      const res = await handleOp(prof.game, op, ctx);
      if (res.repeat || (op.op === 'sync' && prof.game?.v)) return json({ game: res.game });
      const patch = { game: res.game, ...publicColumns(res.game) };
      // compare-and-swap on updated_at so two parallel requests can never overwrite each other
      const { data: saved } = await admin.from('profiles').update(patch).eq('id', user.id).eq('updated_at', prof.updated_at).select('id');
      if (!(saved && saved.length)) continue;

      // ---- things a finished match feeds, after the player's own numbers are safely saved (best effort)
      let challenge: any = null;
      if (op.op === 'result' && res.summary) {
        const wk = res.game.weekly?.key;
        try {
          if (res.summary.words > 0) await admin.rpc('add_community', { p_week: wk, p_n: res.summary.words });
          await admin.from('league_entries').update({ xp: res.game.weekly.xp }).eq('week', wk).eq('user_id', user.id);
          const seed = res.summary.seed;
          if (op.challenge?.create && seed && op.mode !== 'concede') {
            const id = newId();
            await admin.from('challenges').insert({ id, seed, creator: user.id, creator_name: prof.name || 'Believer', creator_score: res.summary.score });
            challenge = { id, seed, creator_name: prof.name || 'Believer', creator_score: res.summary.score, you: res.summary.score, mine: true };
          } else if (typeof op.challenge?.reply === 'string' && op.mode !== 'concede') {
            const { data: row } = await admin.from('challenges').select('*').eq('id', op.challenge.reply).maybeSingle();
            if (row && row.seed === seed && row.creator !== user.id) {
              if (!row.opp) await admin.from('challenges').update({ opp: user.id, opp_name: prof.name || 'Believer', opp_score: res.summary.score, replied_at: new Date().toISOString() }).eq('id', row.id).is('opp', null);
              const mineOpp = row.opp === user.id || !row.opp;
              challenge = { id: row.id, seed, creator_name: row.creator_name, creator_score: row.creator_score, you: res.summary.score, opp_name: mineOpp ? prof.name || 'Believer' : row.opp_name, opp_score: mineOpp ? (row.opp_score ?? res.summary.score) : row.opp_score, mine: false };
            }
          }
        } catch (e) { console.error('side effects failed', e); }
      }
      return json({ game: res.game, summary: res.summary, challenge });
    }
    return json({ error: 'busy, try again' }, 409);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'server error' }, 500);
  }
});
