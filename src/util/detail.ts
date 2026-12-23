import type * as THREE from 'three/webgpu';
/** Close-up models are most of the download, and the opening view never shows them. They wait here until the tank is on screen. */
interface Job {
  url: string;
  at: THREE.Vector3;
  /** Fetches, then gives back the step that puts it in place. */ load: () => Promise<() => void>;
}
const waiting: Job[] = [];
export const later = (job: Job) => {
  waiting.push(job);
};
const frame = () =>
  new Promise<void>((done) => {
    const t = setTimeout(done, 100);
    requestAnimationFrame(() => {
      clearTimeout(t);
      done();
    });
  }); // a hidden tab gets no frames

/** Fetches everything that waits, what is nearest to `eye` first, and puts in at most one model per frame so nothing stutters. */
export async function bringDetail(eye: THREE.Vector3) {
  const missed: string[] = [];
  let turn = Promise.resolve();
  const worker = async () => {
    while (waiting.length) {
      let k = 0;
      waiting.forEach((j, i) => {
        if (j.at.distanceToSquared(eye) < waiting[k].at.distanceToSquared(eye)) k = i;
      });
      const [job] = waiting.splice(k, 1);
      try {
        const place = await job.load().catch(() => job.load());
        await (turn = turn
          .catch(() => {})
          .then(() => {
            place();
            return frame();
          }));
      } catch (e) {
        // one more try: a phone or laptop changes network
        missed.push(job.url);
        console.warn('close-up detail did not arrive, keeping the light version:', job.url, e);
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return missed;
}
