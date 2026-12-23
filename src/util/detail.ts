// Close-up models are most of the download, and the opening view never shows them. They wait here
// until the tank is on screen.
import type * as THREE from 'three/webgpu';

interface Job {
  url: string;
  /** Everywhere the model stands, to fetch the nearest first. May grow until `bringDetail` is called. */
  places: readonly THREE.Vector3[];
  /** Fetches, then gives back the step that puts it in place. */
  load: () => Promise<() => void>;
}

const waiting: Job[] = [];

/** Puts a download off until `bringDetail` is called. */
export const later = (job: Job) => {
  waiting.push(job);
};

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
  Math.min(...places.map((place) => place.distanceToSquared(point)));

/** Takes the waiting job nearest to `point` off the list. */
const takeNearest = (point: THREE.Vector3) => {
  let nearest = 0;
  waiting.forEach((job, i) => {
    if (distanceTo(point, job) < distanceTo(point, waiting[nearest])) nearest = i;
  });
  return waiting.splice(nearest, 1)[0];
};

/**
 * Fetches everything that waits, what is nearest to the point `near` first, and puts in at most one
 * model per frame so nothing stutters. Returns the addresses that did not arrive.
 */
export async function bringDetail(near: THREE.Vector3) {
  const missed: string[] = [];
  let lastTurn = Promise.resolve();
  /** Waits until everything before it is in place, then does the same with this model. */
  const putIn = (place: () => void) => {
    const turn = lastTurn.then(() => {
      place();
      return nextFrame();
    });
    lastTurn = turn.catch(() => {}); // a failure must not hold up the others
    return turn;
  };
  const worker = async () => {
    while (waiting.length) {
      const job = takeNearest(near);
      try {
        // One more try: a phone or laptop changes network.
        const place = await job.load().catch(() => job.load());
        await putIn(place);
      } catch (error) {
        missed.push(job.url);
        console.warn('close-up detail did not arrive, keeping the light version:', job.url, error);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return missed;
}
