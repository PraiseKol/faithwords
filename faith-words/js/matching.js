// Opponent difficulty that follows the player. Not every match is a walkover and not every one is a wall:
// a few wins in a row nudge the bot up, a couple of losses ease it off, and every 4th match the rival is a bit sharper.
export const FORM_KEEP = 6;
export function botLevelFor(d, playerLevel) {
  const form = d.form || [], last = (n) => form.slice(-n);
  let adj = 0;
  if (last(3).length === 3 && last(3).every(Boolean)) adj += 2;           // three wins running: stronger rival
  else if (last(2).length === 2 && last(2).every((w) => !w)) adj -= 2;    // two losses running: a gentler one
  if (adj >= 0 && (d.stats?.games || 0) % 4 === 3 && playerLevel >= 3) adj += 2; // every 4th match: a worthy rival
  return Math.max(1, Math.min(playerLevel + 4, playerLevel + adj));
}
export function recordForm(d, won) { d.form = [...(d.form || []), !!won].slice(-FORM_KEEP); }
