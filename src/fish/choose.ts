// How a fish makes up its mind about a place: it thinks of a number of them at random and takes the best.

/**
 * The best of `tries` proposals, or null if none was any good. `propose` returns null for one that is out
 * of the question, and `score` says how good the others are. `accept` is a last test, asked only about a
 * proposal that beats all before it, because it costs too much to ask every time.
 */
export function bestOf<Proposal>(
  tries: number,
  propose: () => Proposal | null,
  score: (proposal: Proposal) => number,
  accept: (proposal: Proposal) => boolean = () => true,
): Proposal | null {
  let best: Proposal | null = null;
  let highest = -Infinity;
  for (let i = 0; i < tries; i++) {
    const proposal = propose();
    if (proposal === null) continue;
    const points = score(proposal);
    if (points > highest && accept(proposal)) {
      highest = points;
      best = proposal;
    }
  }
  return best;
}
