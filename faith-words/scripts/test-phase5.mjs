// Batch 5 rules: welcome-back gift, adaptive bots, streak alerts, avatars, server comeback op.
import assert from 'node:assert/strict';
import * as P from '../js/progress.js';
import { handleOp } from '../js/serverlogic.js';
import { botLevelFor, recordForm } from '../js/matching.js';
import { plan, alerts } from '../js/reminders.js';
import { COSMETICS, available, avatarOf, equipCosmetic, buyCosmetic } from '../js/cosmetics.js';
import { shareText } from '../js/share.js';

// comeback
const d = P.migrate(P.freshProgress());
assert.equal(P.comebackInfo(d, '2026-12-05'), null, 'no history = no gift');
assert.equal(P.claimComeback(d, '2026-12-01'), null); assert.equal(d.seen, '2026-12-01');
assert.equal(P.comebackInfo(d, '2026-12-04'), null, '3 days away is not enough');
const i = P.comebackInfo(d, '2026-12-05'); assert.deepEqual(i, { gap: 4, coins: 60, hint: 1 });
const c0 = d.coins, h0 = d.inv.hint; assert.ok(P.claimComeback(d, '2026-12-05')); assert.equal(d.coins, c0 + 60); assert.equal(d.inv.hint, h0 + 1);
assert.equal(P.claimComeback(d, '2026-12-05'), null, 'only once');
assert.equal(P.comebackInfo({ seen: '2026-01-01' }, '2026-12-05').coins, 150, 'gift is capped');
// server agrees and cannot be farmed
const now = Date.parse('2026-12-05T12:00:00Z');
let { game } = await handleOp(null, { op: 'sync', local: {} }, { now, uid: 'u' });
game.seen = '2026-11-20';
let r = await handleOp(game, { op: 'comeback', today: '2026-12-05', id: 'a1' }, { now, uid: 'u' });
assert.equal(r.game.coins, game.coins + 115); assert.equal(r.game.seen, '2026-12-05');
r = await handleOp(r.game, { op: 'comeback', today: '2026-12-05', id: 'a2' }, { now, uid: 'u' });
assert.equal(r.summary.comeback, null, 'second claim gives nothing');
await assert.rejects(handleOp(r.game, { op: 'comeback', today: '2030-01-01', id: 'a3' }, { now, uid: 'u' }), /bad date/);
// check-in and results count as being here
const e = P.migrate(P.freshProgress()); P.claimCheckin(e, '2026-12-05'); assert.equal(e.seen, '2026-12-05');

// adaptive bots
const dd = { stats: { games: 0 }, form: [] };
assert.equal(botLevelFor(dd, 5), 5);
dd.form = [true, true, true]; assert.equal(botLevelFor(dd, 5), 7, 'win streak -> stronger');
dd.form = [false, false]; assert.equal(botLevelFor(dd, 5), 3, 'losing -> gentler');
dd.form = []; dd.stats.games = 3; assert.equal(botLevelFor(dd, 5), 7, 'every 4th match is a worthy rival');
assert.equal(botLevelFor({ stats: { games: 3 }, form: [false, false] }, 1), 1, 'never below 1');
for (let k = 0; k < 9; k++) recordForm(dd, k % 2); assert.equal(dd.form.length, 6);

// streak alerts
const at = new Date(2026, 11, 5, 12, 0, 0), dayStr = '2026-12-05';
let a = alerts(at, { streak: 5, last: '2026-12-04', today: dayStr });
assert.deepEqual(a.map((x) => x.id), [200, 201, 202, 300], 'tonight + 2 more + a come-back nudge');
a = alerts(at, { streak: 5, last: dayStr, today: dayStr }); assert.deepEqual(a.map((x) => x.id), [201, 202, 300], 'already checked in: none tonight');
a = alerts(at, { streak: 1, last: '2026-12-04', today: dayStr }); assert.deepEqual(a.map((x) => x.id), [300], 'no streak to protect');
assert.equal(alerts(new Date(2026, 11, 5, 20, 0, 0), { streak: 5, last: '2026-12-04', today: dayStr })[0].id, 201, 'too late for tonight');
assert.equal(plan({ on: true, h: 8 }, at).length, 30, 'verse reminders unchanged');
assert.equal(plan({ on: true, h: 8 }, at, 30, { streak: 5, last: null, today: dayStr }).length, 34);

// avatars
const p = P.migrate(P.freshProgress());
assert.equal(avatarOf(p), '🕊️'); assert.ok(equipCosmetic(p, 'a-lamb')); assert.equal(avatarOf(p), '🐑');
assert.equal(buyCosmetic(p, 'a-lion'), false, 'not enough coins'); p.coins = 500; assert.ok(buyCosmetic(p, 'a-lion')); assert.equal(p.coins, 380);
assert.equal(available(p, COSMETICS.find((c) => c.id === 'a-crown')), false, 'badge avatars stay locked');
assert.equal(COSMETICS.filter((c) => c.slot === 'avatar').length, 12);

// daily share is spoiler-free
const t = shareText({ spec: { kind: 'daily', date: '2026-12-05', label: 'Daily' }, score: 50, oppScore: 30, log: [['you', 'p', 1], ['you', 'w', 1], ['you', 'e']], verse: 'Psalm 34:8', url: 'https://x.test/' });
assert.ok(t.startsWith('Faith Words Daily ⭐ 2026-12-05') && !/Psalm/.test(t) && /🟩/.test(t), t);
console.log('phase 5 rules ok');
