// A short, hands-on lesson inside the very first puzzle: place a tile, place the rest, submit, then meet the power-ups.
// It only runs for a player who has never finished a game, never blocks a tap, and can be skipped.
import { h } from './ui.js';
import { store } from './store.js';
import { track } from './telemetry.js';

let bubble = null, lastStep = null;
const STEPS = {
  drag:   ['👆 Drag a tile from your rack onto a square', 'Tip: you can also tap the tile, then tap the square.', '.rack'],
  more:   ['👍 Nice! Place all 5 tiles', 'Blue cells are clues — the little arrow shows which way the answer runs.', '.grid'],
  submit: ['✅ Now press Submit', 'Right tiles score +1. Wrong ones go back to your rack (−1).', '.main-act'],
  power:  ['💡 Stuck? Use a power-up', 'Hint shows a faint letter. Word reveals a whole answer. Swap trades your tiles.', '.act.hint'],
};
export const tutorialActive = (G) => !!G && !store.d.tutDone && G.spec?.kind === 'main' && G.spec.n === 1 && (store.d.stats?.games || 0) === 0;
function clear() { document.querySelectorAll('.tut-pulse').forEach((e) => e.classList.remove('tut-pulse')); bubble?.remove(); bubble = null; }
export function hideTutorial() { clear(); lastStep = null; }
function finish(skipped) { store.d.tutDone = true; store.save(); clear(); track('tutorial_' + (skipped ? 'skip' : 'done')); }
/** Call after every repaint of the game screen. */
export function updateTutorial(G, isMine) {
  if (!tutorialActive(G)) { if (bubble) hideTutorial(); return; }
  const myTurns = G.st.log.filter((e) => e[0] === 'you' && e[1] === 'e').length;
  let step = null;
  if (myTurns >= 2) return finish(false);
  if (G.st.over) return clear();
  if (myTurns === 0 && isMine) step = G.pend.size === 0 ? 'drag' : G.pend.size < 3 ? 'more' : 'submit';
  else if (myTurns === 1 && isMine) { if (G.pend.size === 0) step = 'power'; else return finish(false); }
  if (!step) { clear(); lastStep = null; return; }
  if (step !== lastStep) { lastStep = step; track('tutorial_step', { step }); }
  const [t, sub, sel] = STEPS[step];
  clear();
  document.querySelector(sel)?.classList.add('tut-pulse');
  bubble = h('div', { class: 'coach' }, h('b', {}, t), h('small', {}, sub), h('button', { class: 'coach-skip', onclick: () => finish(true) }, 'Skip lesson'));
  document.body.append(bubble);
}
