// Batch 5 on screen: profile card & avatars, comeback gift, accessibility, tutorial, chest, invite, church board, feedback, close call.
import { createRequire } from 'module'; const { chromium } = createRequire('/home/claude/.npm-global/lib/node_modules/')('playwright');
const SHOT = '/tmp/claude-0/-home-claude/01cbf9f8-bae8-50ab-a89a-5a15e69bedf1/scratchpad/';
const errs = []; const fail = (m) => { errs.push(m); console.log('FAIL', m); }; const ok = (m) => console.log('ok  ', m);
const b = await chromium.launch();
async function page(seed = {}, signed = false) {
  const p = await (await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true })).newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errs.push('PAGEERR ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | '))); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|fonts/.test(m.text())) console.log('console:', m.text().slice(0, 120)); });
  await p.addInitScript(([sig]) => { window.__fb = []; window.__ev = []; window.__fwMock = { user: sig ? { id: 'u1', email: 't@example.com' } : null, async op(body) { if (body.op === 'invite_info') return { code: 'K7M2QXA', count: 2, cap: 25, coins: 50, redeemed: true }; return { game: {} }; },
    async leaderboard() { return []; }, async loadContent() { return null; }, async churchBoard() { return [{ name: 'Grace Chapel', members: 12, week_xp: 840, mine: true }, { name: 'Hope Church', members: 30, week_xp: 700, mine: false }]; },
    async league() { return { week: '2026-11-30', tier: 1, tierName: 'Bronze', size: 30, endsAt: Date.now() + 1e8, last: null, rows: [] }; }, async myGroups() { return []; }, async myChallenges() { return []; }, async community() { return 0; }, async sendFeedback(k, m, c) { window.__fb.push([k, m]); }, logEvent(k, d) { window.__ev.push(k); } }; }, [signed]);
  await p.goto('http://localhost:8766/?debug', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.fwDebug);
  await p.evaluate((s) => { const d = fwDebug.store.d; d.onboarded = true; Object.assign(d, s); fwDebug.store.save(); }, seed); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1800);
  return p;
}
// 1. comeback
let p = await page({ seen: '2026-11-20' });
await p.waitForSelector('#comeback-ok'); ok('welcome-back sheet appears after a long absence');
const txt = await p.textContent('.modal'); /Welcome back/.test(txt) && /\+\d+ 🪙/.test(txt) ? ok('shows gift: ' + txt.match(/\+\d+ 🪙/)[0]) : fail('gift text');
await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-comeback.png' }); await p.click('#comeback-ok'); await p.waitForTimeout(300);
await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500); (await p.$('#comeback-ok')) ? fail('gift offered twice') : ok('gift only once');
// 2. profile card + avatar
await p.click('#home-avatar'); await p.waitForSelector('#big-av'); ok('profile card opens from the home avatar');
await p.click('#big-av'); await p.waitForSelector('[data-av=a-lamb]'); await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-avatars.png' });
await p.click('[data-av=a-lamb]'); await p.waitForTimeout(300);
(await p.textContent('#big-av')) === '🐑' ? ok('avatar changed to the lamb') : fail('avatar not changed');
await p.click('.modal .btn.ghost'); await p.waitForTimeout(300);
(await p.textContent('#home-avatar')) === '🐑' ? ok('home avatar updated') : fail('home avatar'); await p.keyboard.press('Escape');
// 3. settings: a11y + feedback
await p.evaluate(() => { location.hash = '#/me/settings'; }); await p.waitForTimeout(500);
await p.evaluate(() => { [...document.querySelectorAll('.seg-row')].find((r) => /Text size/.test(r.textContent)).querySelectorAll('button')[2].click(); [...document.querySelectorAll('.seg-row')].find((r) => /Colour-blind/.test(r.textContent)).querySelector('button').click(); });
const ds = await p.evaluate(() => ({ t: document.documentElement.dataset.text, cb: document.documentElement.dataset.cb })); ds.t === 'xl' && ds.cb === '1' ? ok('text size + colour-blind mode applied') : fail('a11y ' + JSON.stringify(ds));
await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-settings.png' });
await p.click('#send-feedback'); await p.fill('#fb-text', 'Please add more Psalms'); await p.click('#fb-send'); await p.waitForTimeout(400);
(await p.evaluate(() => window.__fb.length)) === 1 ? ok('feedback sent') : fail('feedback not sent');
await p.context().close();
// 4. tutorial on the very first puzzle
p = await page({ tutDone: false });
await p.evaluate(() => { location.hash = '#/'; }); await p.click('.cta'); await p.waitForSelector('.coach');
/Drag a tile/.test(await p.textContent('.coach')) ? ok('tutorial step 1: drag a tile') : fail('step1');
await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-tutorial1.png' });
// place one tile by tap
const tile = await p.$('.rack .tile:not(.out)'); await tile.click();
const cellK = await p.evaluate(() => { const g = fwDebug.game(); return g.st.puzzle.cells.findIndex((c, k) => c.t === 'l' && !g.st.board[k].ch); });
await p.click(`.cell[data-k="${cellK}"]`); await p.waitForTimeout(300);
/Place all 5/.test(await p.textContent('.coach')) ? ok('tutorial step 2 after the first tile') : fail('step2 ' + await p.textContent('.coach'));
await p.click('.coach-skip'); (await p.$('.coach')) ? fail('skip did not hide') : ok('lesson can be skipped');
await p.context().close();
// 5. chest + invite + church + opponent intro + close call (signed in)
p = await page({}, true);
await p.evaluate(() => { location.hash = '#/me/invite'; }); await p.waitForSelector('#invite-code'); (await p.textContent('#invite-code')) === 'K7M2QXA' ? ok('invite code shown') : fail('invite code');
await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-invite.png' });
await p.evaluate(() => { location.hash = '#/together'; }); await p.waitForSelector('.church-row'); ok('church ranking lists groups'); await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-church.png' });
await p.evaluate(async () => { const m = await import('/js/celebrate.js'); window.__m = m; m.vsIntro({ name: 'Grace', avatar: '🐑', sub: 'Level 7' }, { name: 'Ruth N.', avatar: '🕊️', sub: 'Level 8' }); });
await p.waitForSelector('.fx.vs.in'); await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-vs.png' }); ok('found-an-opponent intro');
await p.waitForTimeout(2600); (await p.$('.fx.vs')) ? fail('intro did not close') : ok('intro closes by itself');
await p.evaluate(() => { window.__m.levelUp(8); }); await p.waitForSelector('.fx.lvlup.in'); await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-levelup.png' }); await p.click('.fx.lvlup'); ok('level-up screen');
await p.evaluate(() => { window.__m.streakMilestone(7); }); await p.waitForSelector('.fx.streak.in'); await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-streak.png' }); await p.click('.fx.streak'); ok('streak milestone');
await p.evaluate(() => { window.__m.chestReveal([Object.assign(document.createElement('span'), { textContent: '+60 🪙' })]); }); await p.waitForSelector('.fx-prize', { timeout: 3000 }); await p.waitForTimeout(700); await p.screenshot({ path: SHOT + 'b5-chest.png' }); ok('chest opens with a prize');
await p.context().close();
await b.close();
errs.forEach((e) => console.log('ERR', e)); console.log(errs.length ? `${errs.length} problem(s)` : 'ui check 12 passed'); process.exit(errs.length ? 1 : 0);
