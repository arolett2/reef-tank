import * as THREE from 'three/webgpu';
import type { LeanIn, Spot } from '../controls';
import type { Mind } from '../fish/mind';
import { apparentDepth } from '../render/glass';
import { kit, split, stage, tune, type Layer } from '../render/stage';
import { ripple, type ReefLights } from '../render/water';
import { VIEWS } from '../tank';
import type { Hour } from '../ui';
import { Orbit } from './orbit';
import { buildChains, buildEdges, buildFishMinds, buildSeat } from './overlays';
import { css } from './style';
import { BUILD, DOING, STEPS, buildAt, type Control } from './words';

interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  canvas: HTMLElement;
  lean: LeanIn;
  lights: ReefLights;
  night: { value: any };
  post: {
    view: { value: any };
    eyeZ: { value: any };
    focus: { blur: { value: any } };
    backstage(open: boolean): void;
  };
  shell: {
    panes: THREE.Mesh[];
    back: THREE.Mesh;
    wall: THREE.Mesh;
    cabinet: THREE.Mesh;
    glass: THREE.Mesh[];
    lamp: THREE.Mesh[];
  };
  reef: { rocks: THREE.Object3D[]; bed: THREE.Object3D[] };
  corals: any[];
  torch: { mesh: THREE.Mesh; chain: any; count: number; points: number };
  fish: {
    mind: Mind;
    spots: Spot[];
    feed(x: number, z: number): void;
    startle(at: THREE.Vector3): void;
  } | null;
  hardware: THREE.Object3D;
  hour(): Hour;
  setHour(h: Hour): void;
  setNight(k: number): void;
  toggleUI(show: boolean): void;
  dock(right: number, bottom: number): void;
  rebuild(): Promise<void>;
}
const FINISHED: Record<Layer, number> = {
  paint: 1,
  bump: 1,
  shadow: 1,
  ripples: 1,
  glow: 1,
  flesh: 1,
  shade: 1,
  haze: 1,
  bend: 1,
  cups: 1,
  polyps: 1,
  tentacles: 1,
  smooth: 1,
  lens: 1,
  grade: 1,
  facets: 0,
  hint: 0,
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export function buildBackstage(w: World) {
  const want: Record<Layer, number> & { apart: number; waves: number } = { ...FINISHED, apart: 0, waves: 1 };
  let apart = 0;
  const orbit = new Orbit(w.camera, w.canvas),
    edges = buildEdges(() => [...w.reef.rocks, ...w.corals.slice(1).map((c) => c.object), w.torch.mesh]),
    chains = buildChains(w.torch),
    seat = buildSeat(w.scene),
    minds = w.fish && buildFishMinds(w.scene, w.fish.mind);
  let open = false,
    at = 0,
    leaving = 0,
    hourBefore: Hour = 'day',
    playing = 0;

  // --- pulling the set apart
  const moves: { o: THREE.Object3D; from: THREE.Vector3; by: THREE.Vector3 }[] = [],
    V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const move = (o: THREE.Object3D, by: THREE.Vector3) => moves.push({ o, from: o.position.clone(), by });
  for (const r of w.reef.rocks) move(r, V(r.position.x * 0.45, 0.02, 0));
  for (const c of w.corals.slice(1)) if (c.object) move(c.object, V(c.object.position.x * 0.45, 0.17, 0.02));
  move(w.torch.mesh, V(w.torch.mesh.position.x * 0.45, 0.19, 0.02));
  for (const b of w.reef.bed) move(b, V(0, -0.14, 0));
  for (const l of w.shell.lamp) move(l, V(0, 0.16, 0));
  for (const g of w.shell.glass) move(g, V(0, 0, 0.3));
  move(w.shell.back, V(0, 0, -0.28));
  move(w.shell.wall, V(0, 0, -0.75));
  move(w.shell.cabinet, V(0, -0.34, 0));
  move(w.hardware, V(0, 0.02, -0.12));
  const placed =
    (o: THREE.Object3D, x = 0, y = 0, z = 0) =>
    () =>
      o.getWorldPosition(new THREE.Vector3()).add(V(x, y, z));

  // --- the panel
  const style = el('style');
  style.textContent = css;
  document.head.append(style);
  const panel = el('aside');
  panel.id = 'back';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Behind the scenes');
  const top = el('header'),
    where = el('nav'),
    body = el('div', 'body'),
    foot = el('footer'),
    shut = el('button', 'shut', 'Back to the tank');
  where.setAttribute('aria-label', 'Steps');
  shut.type = 'button';
  shut.onclick = () => close();
  top.append(el('strong', '', 'Behind the scenes'), shut);
  const tabs = STEPS.map((s, i) => {
    const b = el('button', '', s.name);
    b.type = 'button';
    b.onclick = () => go(i);
    where.append(b);
    return b;
  });
  const prev = el('button', '', 'Back'),
    next = el('button', 'main', 'Next'),
    stats = el('p', 'stats');
  prev.type = next.type = 'button';
  prev.onclick = () => go(at - 1);
  next.onclick = () => (at === STEPS.length - 1 ? close() : go(at + 1));
  foot.append(prev, next);
  body.tabIndex = 0;
  body.setAttribute('role', 'group');
  body.setAttribute('aria-label', 'This step');
  panel.append(top, where, body, stats, foot);
  const line = el('div');
  line.id = 'wipe';
  line.hidden = true;
  line.tabIndex = 0;
  line.setAttribute('role', 'slider');
  line.setAttribute('aria-label', 'Compare with the finished tank');
  line.setAttribute('aria-valuemin', '0');
  line.setAttribute('aria-valuemax', '100');
  line.append(el('span', 'l', 'Finished'), el('span', 'r', 'This step'), el('i'));
  const tags = el('div');
  tags.id = 'tags';
  document.body.append(panel, line, tags);
  const wipe = (k: number) => {
    split.value = Math.min(Math.max(k, 0), 1);
    line.style.left = `${split.value * w.canvas.clientWidth}px`;
    line.style.setProperty(
      '--grip',
      `${Math.max(24 - split.value * w.canvas.clientWidth, 0) - Math.max(split.value * w.canvas.clientWidth - w.canvas.clientWidth + 24, 0)}px`,
    );
    line.setAttribute('aria-valuenow', String(Math.round(split.value * 100)));
    line.classList.toggle('edge', split.value < 0.12);
  };
  line.onpointerdown = (e) => {
    line.setPointerCapture(e.pointerId);
    e.preventDefault();
    line.focus();
  };
  line.onpointermove = (e) => {
    if (line.hasPointerCapture(e.pointerId)) wipe(e.clientX / w.canvas.clientWidth);
  };
  line.onkeydown = (e) => {
    const d = { ArrowLeft: -0.03, ArrowRight: 0.03 }[e.key];
    if (d) {
      wipe(split.value + d);
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // --- name tags that follow things on screen
  let live: {
    e: HTMLElement;
    at: () => THREE.Vector3;
    say?: () => string;
    wet: boolean;
    front?: boolean;
    w?: number;
  }[] = [];
  const clearTags = () => {
    live = [];
    tags.replaceChildren();
  };
  const tag = (text: string, at: () => THREE.Vector3, wet = false, say?: () => string) => {
    const e = el('span', '', text);
    tags.append(e);
    live.push({ e, at, say, wet, front: /^(Painted|Room)/.test(text) });
  };
  const setTags = () => {
    clearTags();
    const s = w.shell;
    tag('Your eye', () => seat.at.clone());
    tag('Lamp', placed(s.lamp[0], 0.3, 0.03));
    tag('Painted back', placed(s.back, 0.42, 0.1));
    tag('Room wall: one flat card', placed(s.wall, -0.75, 0.25));
    tag('Cabinet: an empty box', placed(s.cabinet, 0.2, 0.2, 0.28));
    tag('Rock', placed(w.reef.rocks[1], 0.1, 0.06, 0.09));
    tag('Sand', () => V(0.46, 0.05 - 0.14 * apart, -0.05));
    tag('Coral', placed(w.corals[1].object, 0, 0.11));
    tag('Pump', () => V(-0.6, 0.47, -0.36 - 0.12 * apart));
    tag('Glass edges', placed(s.glass[0], -0.45, 0));
  };
  const moodTags = () => {
    clearTags();
    w.fish?.mind.fish.forEach((f, i) =>
      tag(
        '',
        () =>
          w.fish!.spots[i].moving!()
            .clone()
            .add(V(0, f.TL * 0.42, 0)),
        true,
        () => DOING[f.state] ?? f.state,
      ),
    );
  };
  const drawTags = () => {
    const c = w.camera,
      W = w.canvas.clientWidth,
      H = w.canvas.clientHeight;
    const taken: number[][] = [];
    for (const t of live) {
      const p = t.at();
      if (t.wet && p.z < 0 && !orbit.active) {
        const E = c.position,
          r = Math.hypot(p.x - E.x, p.y - E.y);
        p.z += (-apparentDepth(-p.z, r, Math.max(E.z, 1e-3)).z - p.z) * stage.bend.value;
      }
      const words = t.say?.();
      if (words !== undefined && t.e.textContent !== words) {
        t.e.textContent = words;
        t.w = 0;
      }
      const hidden = t.front && c.position.z < p.z;
      p.project(c);
      const seen = !hidden && p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
      t.e.style.opacity = seen ? '1' : '0';
      if (!seen) continue;
      const mid = ((p.x + 1) / 2) * W,
        half = (t.w ||= t.e.offsetWidth) / 2 + 2,
        x = Math.min(Math.max(mid, half), W - half),
        lift = W < 600 ? 1 : 3;
      let y = ((1 - p.y) / 2) * H;
      let hit: number[] | undefined;
      for (let k = 0; k <= lift; k++) {
        hit = taken.find((o) => Math.abs(o[0] - x) < o[2] + half && Math.abs(o[1] - y) < 25);
        if (!hit) break;
        if (k === lift) break;
        y = hit[1] - 25;
      }
      if (hit) {
        t.e.style.opacity = '0';
        continue;
      } // no room: better no label than one far from its fish
      taken.push([x, y, half]);
      t.e.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`;
    }
  };

  // --- what each control does
  const mirrors = (yes: boolean) => {
    for (const p of w.shell.panes) p.visible = yes;
  };
  const buildStop = (n: number) => {
    const b = buildAt(n);
    Object.assign(want, FINISHED, b.look);
    mirrors(b.mirrors);
    const s = body.querySelector('.stop');
    if (s) s.textContent = BUILD[n].name;
  };
  const lookAt = (name: string, close?: [number, number]) => {
    const s = w.lean.spots.find((q) => q.name === name);
    if (s) w.lean.focus(close ? { ...s, close: close[0], fov: close[1] } : s);
  };
  const set: Record<string, (v: any) => void> = {
    apart: (v) => {
      want.apart = v;
      orbit.back(2.15 + 0.5 * v);
    },
    seat: (v) => seat.show(v),
    labels: (v) => (v ? setTags() : clearTags()),
    surface: (v) => {
      want.facets = v === 'facets' ? 1 : 0;
      edges.show(v === 'edges');
    },
    copy: (v) => {
      const light = v === 'light';
      if (light !== tune.light) {
        line.hidden = light;
        wipe(light ? 0 : 0.42);
      }
      tune.light = light;
    } /* the simple copy is on both sides of the line, so there is nothing to compare */,
    map: (v) => {
      w.post.view.value = v ? 5 : 0;
      if (v) wipe(0);
    },
    hour: (v) => w.setHour(v),
    cups: (v) => {
      want.cups = v;
      press('where', 'Table Acropora');
    },
    polyps: (v) => {
      want.polyps = v;
      press('where', "Bird's nest coral");
    },
    tentacles: (v) => {
      want.tentacles = v;
      chains.show(v < 0.95);
      press('where', 'Torch coral');
    },
    where: (v) => lookAt(v, v === "Bird's nest coral" ? [0.06, 9] : undefined),
    balls: (v) => minds?.balls(v),
    goals: (v) => minds?.goals(v),
    moods: (v) => (v ? moodTags() : clearTags()),
    swim: (v) => {
      tune.swim = v;
    },
    slow: (v) => {
      tune.speed = v ? 0.2 : 1;
    },
    feed: () => w.fish?.feed(0, -0.2),
    startle: () => w.fish?.startle(V(0, 0.34, -0.2)),
    waves: (v) => {
      want.waves = v;
    },
    view: (v) => {
      w.post.view.value = Number(v);
      if (v === '4') w.lean.home();
      else if (w.lean.following === null) lookAt('Zoanthids');
    },
    build: (v) => buildStop(v),
    play: () => play(),
  };
  const press = (id: string, value: string) =>
    body
      .querySelector<HTMLButtonElement>(`[data-id="${id}"] [data-v="${value}"][aria-pressed=false]`)
      ?.click();
  const play = () => {
    clearInterval(playing);
    const bar = body.querySelector<HTMLInputElement>('[data-id=build] input')!;
    let n = 0;
    const show = () => {
      bar.value = String(n);
      buildStop(n);
    };
    show();
    playing = window.setInterval(() => {
      if (++n >= BUILD.length) return clearInterval(playing);
      show();
    }, 1900);
  };
  const control = (c: Control) => {
    if (c.kind === 'button') {
      const b = el('button', 'do', c.label);
      b.type = 'button';
      b.onclick = () => set[c.id](true);
      return b;
    }
    if (c.kind === 'layer' || c.kind === 'switch') {
      const isOn = () =>
          c.kind === 'switch'
            ? c.start
            : c.layer === 'mirrors'
              ? w.shell.panes[0]?.visible
              : want[c.layer] > 0.5,
        b = el('button', 'sw');
      b.type = 'button';
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(!!isOn()));
      const t = el('span', '', c.label);
      if (c.note) t.append(el('small', '', c.note));
      b.append(t, el('i'));
      b.onclick = () => {
        const yes = b.getAttribute('aria-checked') !== 'true';
        b.setAttribute('aria-checked', String(yes));
        if (c.kind === 'switch') set[c.id](yes);
        else if (c.layer === 'mirrors') mirrors(yes);
        else {
          want[c.layer] = yes ? 1 : 0;
          press('view', '0');
        }
      };
      /* a working picture would hide what the switch does */ if (c.kind === 'switch' && c.start)
        set[c.id](true);
      return b;
    }
    const box = el('div', c.kind);
    box.dataset.id = c.id;
    const name = el('label', '', c.label);
    box.append(name);
    if (c.kind === 'choice') {
      const row = el('div', 'row'),
        start = c.id === 'hour' ? w.hour() : c.start;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', c.label);
      const hint = el('small');
      for (const [v, text, note] of c.options) {
        const b = el('button', '', text);
        b.type = 'button';
        b.dataset.v = v;
        b.setAttribute('aria-pressed', String(v === start));
        b.onclick = () => {
          for (const o of row.children) o.setAttribute('aria-pressed', String(o === b));
          if (note !== undefined) hint.textContent = note;
          set[c.id](v);
        };
        row.append(b);
        if (v === start && note) hint.textContent = note;
      }
      box.append(row, hint);
      return box;
    }
    const bar = el('input');
    bar.type = 'range';
    bar.min = String(c.min);
    bar.max = String(c.max);
    bar.step = c.steps ? String((c.max - c.min) / c.steps) : 'any';
    bar.value = String(c.start);
    bar.id = `back-${c.id}`;
    name.htmlFor = bar.id;
    bar.oninput = () => {
      clearInterval(playing);
      set[c.id](Number(bar.value));
    };
    const ends = el('div', 'ends');
    ends.append(el('span', '', c.ends[0]), el('span', '', c.ends[1]));
    if (c.id === 'build') name.append(el('b', 'stop'));
    box.append(bar, ends);
    return box;
  };

  // --- moving between steps
  const reset = () => {
    clearInterval(playing);
    Object.assign(want, FINISHED, { apart: 0, waves: 1 });
    Object.assign(tune, { speed: 1, swim: 1, light: false });
    w.post.view.value = 0;
    mirrors(true);
    edges.show(false);
    chains.show(false);
    seat.show(false);
    minds?.balls(false);
    minds?.goals(false);
    clearTags();
    wipe(0);
    line.hidden = true;
    if (w.hour() !== hourBefore) w.setHour(hourBefore);
  };
  const go = (i: number) => {
    if (i < 0 || i >= STEPS.length) return;
    const s = STEPS[(at = i)];
    reset();
    Object.assign(want, s.base);
    mirrors(s.mirrors ?? true);
    tabs.forEach((b, k) => b.setAttribute('aria-current', k === i ? 'step' : 'false'));
    tabs[i].scrollIntoView({ block: 'nearest', inline: 'center' });
    const say = (html: string) => {
        const p = el('p');
        p.innerHTML = html;
        return p;
      },
      code = el('ul', 'code');
    for (const [f, what] of s.code) {
      const li = el('li');
      li.append(el('code', '', f), ` ${what}`);
      code.append(li);
    }
    const tryIt = say(`<b>Try this.</b> ${s.look}`);
    tryIt.className = 'try';
    const board = el('div', 'board');
    body.replaceChildren(
      el('h2', '', s.title),
      ...s.text.map(say),
      board,
      tryIt,
      el('h3', '', 'In the code'),
      code,
    );
    body.scrollTop = 0;
    if (i === STEPS.length - 1) {
      const p = el('p');
      p.append('For the full story, with code walked through line by line, read ');
      const a = el('a', '', 'How the reef tank works');
      a.href = '(a private page)';
      a.target = '_blank';
      a.rel = 'noopener';
      p.append(a, '.');
      body.append(p);
    }
    board.append(...s.controls.map(control));
    if (s.id === 'build') buildStop(0);
    if (s.wipe !== undefined) {
      line.hidden = false;
      wipe(s.wipe);
    }
    prev.disabled = i === 0;
    next.textContent = i === STEPS.length - 1 ? 'Finish' : `Next: ${STEPS[i + 1].name}`;
    const sit = () => {
      w.lean.enabled = true;
      if (s.seat === 'front') w.lean.home();
      else lookAt(s.seat, s.close);
    };
    if (s.seat === 'outside') {
      w.lean.enabled = false;
      orbit.leaveSeat();
    } else if (orbit.active) {
      const v = VIEWS.wide;
      orbit.returnTo(V(...v.eye), V(...v.target), v.fov, () => {
        w.lean.jump(v.eye, v.target, v.fov);
        sit();
      });
    } else sit();
  };
  const fit = () => {
    if (!open) return w.dock(0, 0);
    const wide = innerWidth >= 760;
    panel.classList.toggle('low', !wide);
    wide ? w.dock(panel.offsetWidth, 0) : w.dock(0, panel.offsetHeight);
    wipe(split.value);
  };
  addEventListener('resize', fit);
  addEventListener('keydown', (e) => {
    if (open && e.key === 'Escape') close();
  });
  const cover = el('div', '', 'Opening the workshop… (longer the first time)');
  cover.id = 'cover';
  cover.hidden = true;
  cover.setAttribute('role', 'status');
  document.body.append(cover);
  let opening = false;
  const lid = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.17).rotateX(-Math.PI / 2),
    new THREE.MeshBasicNodeMaterial({ color: 0x07090d }),
  );
  lid.position.y = 0.0135;
  lid.visible = false;
  w.shell.lamp[0].add(lid); // the lights hang above the bar, to stand in for bending, and would light its top
  let came: Element | null = null;
  const show = async (i = 0) => {
    if (open) return go(i);
    if (opening) return;
    came = document.activeElement;
    if (!kit.in) {
      opening = true;
      cover.hidden = false;
      w.post.backstage(true);
      await new Promise((r) => setTimeout(r, 60));
      try {
        await w.rebuild();
      } finally {
        opening = false;
        cover.hidden = true;
      }
    }
    open = true;
    leaving = 0;
    hourBefore = w.hour();
    lid.visible = true;
    w.toggleUI(false);
    w.post.backstage(true);
    panel.hidden = false;
    fit();
    go(i);
    next.focus({ preventScroll: true });
  };
  const close = () => {
    if (!open) return;
    reset();
    open = false;
    panel.hidden = true;
    fit();
    w.toggleUI(true);
    leaving = 1.2;
    lid.visible = false;
    w.lean.home();
    const v = VIEWS.wide;
    const to =
      came instanceof HTMLElement && came !== document.body && came.isConnected
        ? came
        : [...document.querySelectorAll<HTMLElement>('#ui button')].find(
            (b) => b.textContent === 'Behind the scenes',
          );
    to?.focus({ preventScroll: true });
    if (orbit.active)
      orbit.returnTo(V(...v.eye), V(...v.target), v.fov, () => {
        w.lean.enabled = true;
        w.lean.jump(v.eye, v.target, v.fov);
      });
  };
  const named = () => {
    const m = location.hash.match(/^#behind-the-scenes(?:-([a-z]+))?$/);
    if (m)
      show(
        Math.max(
          STEPS.findIndex((s) => s.id === m[1]),
          0,
        ),
      );
  };
  addEventListener('hashchange', named);
  setTimeout(named);

  let tick = 0,
    frames = 0;
  const count = new Intl.NumberFormat('en');
  return {
    open: (i?: number) => show(i),
    close,
    go,
    get step() {
      return open ? STEPS[at].id : null;
    },
    orbit,
    want,
    /** Moves the camera if this view holds it. */
    camera(dt: number) {
      if (!orbit.active) return false;
      orbit.update(dt);
      w.post.focus.blur.value = 0;
      return true;
    },
    before(dt: number) {
      if (!open && !leaving && !orbit.active) return;
      if (leaving) {
        leaving = Math.max(leaving - dt, 0);
        if (!leaving) {
          for (const k of Object.keys(FINISHED) as Layer[]) stage[k].value = FINISHED[k];
          w.post.backstage(false);
        }
      }
      const a = 1 - Math.exp(-dt * 6);
      for (const k of Object.keys(FINISHED) as Layer[]) {
        const d = want[k] - stage[k].value;
        stage[k].value = Math.abs(d) < 0.002 ? want[k] : stage[k].value + d * a;
      }
      ripple.value += (want.waves - ripple.value) * a;
      if (Math.abs(want.waves - ripple.value) < 0.002) ripple.value = want.waves;
      const was = apart;
      apart += (want.apart - apart) * a;
      if (Math.abs(want.apart - apart) < 0.001) apart = want.apart;
      if (apart !== was)
        for (const m of moves) {
          m.o.position.copy(m.from).addScaledVector(m.by, apart);
          m.o.updateMatrixWorld(true);
        }
      w.post.eyeZ.value = w.camera.position.z;
      edges.follow();
      if (w.fish) minds?.update(w.fish.spots);
    },
    after(dt: number) {
      if (!open) return;
      drawTags();
      tick += dt;
      frames++;
      if (tick < 0.5) return;
      const r = (w.renderer.info as any).render;
      stats.textContent = `Drawing ${(r.triangles / 1e6).toFixed(1)} million triangles in ${count.format(r.drawCalls)} batches, ${Math.round(frames / tick)} times a second`;
      tick = frames = 0;
    },
  };
}
