import type * as THREE from 'three/webgpu';
/** Close-up models are most of the download, and the opening view never shows them. They wait here until the tank is on screen. */
interface Job { url: string; at: THREE.Vector3; load: () => Promise<(() => void)[]>; }
const waiting: Job[] = [];
export const later = (job: Job) => { waiting.push(job); };
const frame = () => new Promise<void>((done) => { const t = setTimeout(done, 100); requestAnimationFrame(() => { clearTimeout(t); done(); }); }); // a hidden tab gets no frames

/** Fetches everything that waits, what is nearest to `eye` first, and puts it in one small step per frame so nothing stutters. */
export async function bringDetail(eye: THREE.Vector3) {
  const missed: string[] = [];
  const worker = async () => {
    while (waiting.length) {
      let k = 0; waiting.forEach((j, i) => { if (j.at.distanceToSquared(eye) < waiting[k].at.distanceToSquared(eye)) k = i; });
      const [job] = waiting.splice(k, 1);
      try { const steps = await job.load().catch(() => job.load()); for (const s of steps) { s(); await frame(); } } // one more try: a phone or laptop changes network
      catch (e) { missed.push(job.url); console.warn('close-up detail did not arrive, keeping the light version:', job.url, e); }
    }
  };
  await Promise.all([worker(), worker(), worker()]); return missed;
}
