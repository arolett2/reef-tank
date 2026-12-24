// Most of the download is close-up detail that the opening view does not show. It waits here until the
// tank is on screen.
import type * as THREE from 'three/webgpu';

interface Job {
  url: string;
  /**
   * Everywhere it stands, to fetch the nearest first. May grow until `bringDetail` is called. Null if the
   * opening view shows it, but a stand-in will do until it is here: it is fetched before all others.
   */
  places: readonly THREE.Vector3[] | null;
  /** Fetches, then gives back the step that puts it in place. */
  load: () => Promise<() => void>;
}

const waiting: Job[] = [];

/** Something that is fetched later. */
export interface Arriving<Value> {
  /** Calls back when it has arrived, or at once if it has. */
  whenHere(use: (value: Value) => void): void;
}

/** Puts a download off until `bringDetail` is called. */
export function later<Value>(
  url: string,
  places: Job['places'],
  load: () => Promise<Value>,
): Arriving<Value> {
  const uses: ((value: Value) => void)[] = [];
  let arrived: { value: Value } | null = null;
  waiting.push({
    url,
    places,
    load: async () => {
      const value = await load();
      return () => {
        arrived = { value };
        for (const use of uses) use(value);
      };
    },
  });
  return {
    whenHere(use) {
      if (arrived) use(arrived.value);
      else uses.push(use);
    },
  };
}

/** Waits for the next frame, or 100 ms: a hidden tab gets no frames. */
const nextFrame = () =>
  new Promise<void>((done) => {
    const timeout = setTimeout(done, 100);
    requestAnimationFrame(() => {
      clearTimeout(timeout);
      done();
    });
  });

/** Squared distance from `point` to the nearest place of a job; endless if it stands nowhere. */
const distanceTo = (point: THREE.Vector3, { places }: Job) =>
  places ? Math.min(...places.map((place) => place.distanceToSquared(point))) : -1;

/** Takes the waiting job nearest to `point` off the list. */
const takeNearest = (point: THREE.Vector3) => {
  let nearest = 0;
  waiting.forEach((job, i) => {
    if (distanceTo(point, job) < distanceTo(point, waiting[nearest])) nearest = i;
  });
  return waiting.splice(nearest, 1)[0];
};

/** How many files are fetched at the same time. */
const WORKERS = 4;

/**
 * Fetches everything that waits: first what the opening view shows, then, once the tank is `onScreen`, what
 * is nearest to the point `near`. Nothing is put in place before `onScreen`, and then at most one thing per
 * frame, so nothing stutters. Returns the addresses that did not arrive.
 */
export async function bringDetail(near: THREE.Vector3, onScreen: Promise<void>) {
  const missed: string[] = [];
  const inPlace: Promise<void>[] = [];
  let lastTurn = onScreen;
  /** Waits until everything before it is in place, then does the same with this one. */
  const putIn = (place: () => void) => {
    const turn = lastTurn.then(() => {
      place();
      return nextFrame();
    });
    lastTurn = turn.catch(() => {}); // a failure must not hold up the others
    return turn;
  };
  const miss = (url: string, error: unknown) => {
    missed.push(url);
    console.warn('close-up detail did not arrive, keeping the light version:', url, error);
  };
  const worker = async () => {
    while (waiting.length) {
      if (waiting.every(({ places }) => places)) await onScreen;
      if (!waiting.length) return; // another worker was faster
      const { url, places, load } = takeNearest(near);
      try {
        // One more try: a phone or laptop changes network.
        const place = await load().catch(() => load());
        const turn = putIn(place).catch((error) => miss(url, error));
        inPlace.push(turn);
        if (places) await turn; // full models are large: do not pile them up in memory
      } catch (error) {
        miss(url, error);
      }
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
  await Promise.all(inPlace);
  return missed;
}
