import * as THREE from 'three/webgpu';
import {
  Fn as FnT,
  cameraPosition,
  exp,
  float,
  fract,
  hash,
  instanceIndex,
  length,
  mix,
  output,
  positionGeometry,
  positionWorld,
  reflector,
  sin,
  smoothstep,
  time,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { flow } from '../life-flow';
import { InTank, apparentWorld } from '../render/glass';
import { kit, layer, on } from '../render/stage';
import { surface, type ReefLights } from '../render/water';
import { TANK } from '../tank';
const Fn = FnT as any;

/** Seen by the viewer but not by the mirrors: the mirrors themselves, polyps and particles. */
export const VIEWER_ONLY = 1;
const { width: W, depth: D, height: H, water: Y } = TANK;

/** Water between the glass and what you look at: red goes first, and fine particles add a faint blue veil. */
export function waterVeil(lights: ReefLights) {
  const seen = varying(apparentWorld(positionWorld, cameraPosition), 'vSeen') as any;
  const k = cameraPosition.z.div(cameraPosition.z.sub(seen.z).max(1e-3));
  const entry = mix(cameraPosition, seen, k),
    path = layer('float', length(positionWorld.sub(entry)), 'haze').toVar();
  const lampPath = layer('float', float(Y).sub(positionWorld.y).max(0), 'haze');
  const keep = exp(vec3(0.264, 0.05, 0.01).negate().mul(path.add(lampPath)));
  const veil = exp(path.mul(-0.1)).oneMinus(),
    glow = (lights.rgb as any)
      .mul(vec3(0.045, 0.085, 0.12))
      .mul(smoothstep(0, Y, positionWorld.y).mul(0.6).add(0.4));
  return vec4(output.rgb.mul(keep).mul(veil.oneMinus()).add(glow.mul(veil)), output.a);
}

export function buildShell(scene: THREE.Scene, lights: ReefLights, opts: { mirrors?: boolean } = {}) {
  const group = new THREE.Group();
  scene.add(group);
  const Basic = InTank(THREE.MeshBasicNodeMaterial),
    Std = InTank(THREE.MeshStandardNodeMaterial);
  const put = (g: THREE.BufferGeometry, m: any, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.frustumCulled = false;
    group.add(o);
    return o;
  };
  const mirrors: any[] = [],
    panes: THREE.Mesh[] = [];

  if (opts.mirrors !== false) {
    // Beyond 48 degrees water-to-air is a perfect mirror, and every sight line through the front pane is beyond it.
    const flatMirror = (scale: number, place: (t: THREE.Object3D) => void) => {
      const r: any = reflector({ resolutionScale: scale, bounces: false, samples: 4 });
      place(r.target);
      scene.add(r.target);
      mirrors.push(r);
      // The mirror is drawn from inside the first pass, which has lighting switched off; without this it would be black.
      const inner = r.reflector,
        base = inner.updateBefore.bind(inner),
        lit = new (THREE as any).Lighting();
      inner.updateBefore = (frame: any) => {
        const R = frame.renderer,
          old = R.lighting;
        R.lighting = lit;
        try {
          return base(frame);
        } finally {
          R.lighting = old;
        }
      };
      const cam0 = inner.getVirtualCamera.bind(inner);
      inner.getVirtualCamera = (c: any) => {
        const v = cam0(c);
        v.layers.mask = 0b101;
        return v;
      }; // 2 = light models for mirrors only
      return r;
    };
    const top = flatMirror(0.5, (t) => {
      t.position.set(0, Y, -D / 2);
      t.rotation.x = Math.PI / 2;
    });
    const s = varying(surface(positionWorld.xz)) as any;
    top.uvNode = top.uvNode.add(vec2(s.y, s.z.negate()).mul(0.55));
    const mt: any = new Basic({ side: THREE.DoubleSide } as any);
    mt.fog = false;
    mt.colorNode = top.rgb.mul(0.96); // the mirrored picture already holds the whole path through the water
    const surf = put(new THREE.PlaneGeometry(W, D, 160, 72).rotateX(Math.PI / 2), mt, 0, Y, -D / 2);
    surf.layers.set(VIEWER_ONLY);
    panes.push(surf);
    for (const side of [-1, 1]) {
      const r = flatMirror(0.5, (t) => {
        t.position.set((side * W) / 2, 0, -D / 2);
        t.rotation.y = (-side * Math.PI) / 2;
      });
      const m: any = new Basic({ side: THREE.DoubleSide } as any);
      m.fog = false;
      m.colorNode = r.rgb.mul(vec3(0.88, 0.91, 0.9));
      const pane = put(
        new THREE.PlaneGeometry(D, Y, 40, 24).rotateY((-side * Math.PI) / 2),
        m,
        (side * W) / 2,
        Y / 2,
        -D / 2,
      );
      pane.layers.set(VIEWER_ONLY);
      panes.push(pane);
    }
  }
  // The side mirrors cannot see the mirrored surface; without this they would look out through it at the room wall.
  const lid: any = new Basic();
  lid.colorNode = (lights.rgb as any)
    .mul(vec3(0.007, 0.012, 0.021))
    .mul((varying(surface(positionWorld.xz)) as any).y.mul(6).add(1).max(0.2));
  put(new THREE.PlaneGeometry(W, D, 40, 20).rotateX(Math.PI / 2), lid, 0, Y - 0.0005, -D / 2).layers.set(2);
  // Nor can the mirrors see each other: a plain blue pane stands in at each side, or the rippled surface would mirror the brown room beyond.
  const stand: any = new Basic();
  stand.colorNode = (lights.rgb as any)
    .mul(vec3(0.006, 0.011, 0.02))
    .mul(smoothstep(0, Y, positionWorld.y).mul(0.8).add(0.5));
  for (const side of [-1, 1])
    put(
      new THREE.PlaneGeometry(D, Y, 20, 12).rotateY((-side * Math.PI) / 2),
      stand,
      side * (W / 2 + 0.0005),
      Y / 2,
      -D / 2,
    ).layers.set(2);
  // Painted back pane.
  const paint: any = new Std({ color: 0x060b14, roughness: 1 } as any);
  paint.receivedShadowNode = (sh: any) => {
    const s = mix(float(0.62), float(1), sh) as any;
    return kit.in ? s.sub(1).mul(on('shadow')).add(1) : s;
  }; // two wide lamps and a tank full of scattered light leave only faint shadows back there
  const back = put(new THREE.PlaneGeometry(W, Y, 64, 32), paint, 0, Y / 2, -D);
  back.receiveShadow = true;

  // Room side: plain materials, no water veil.
  const room = (o: any) => {
    const m: any = new THREE.MeshStandardNodeMaterial(o);
    m.fog = false;
    return m;
  };
  const spill = (lights.rgb as any).mul(uniform(1));
  const wall: any = new THREE.MeshBasicNodeMaterial();
  wall.fog = false;
  wall.colorNode = Fn(() => {
    // light leaking from the lamp and the tank onto the wall behind
    const p = positionWorld,
      up = length(p.xy.sub(vec2(0, 0.8)).mul(vec2(0.62, 1))),
      glow = exp(up.mul(-3.1)).mul(0.1).add(0.0035);
    return spill
      .mul(vec3(0.82, 0.78, 0.74))
      .mul(glow)
      .mul(
        hash(uv().mul(4096).floor().dot(vec2(1, 4096)))
          .mul(0.03)
          .add(0.985),
      );
  })();
  const card = put(new THREE.PlaneGeometry(7, 4), wall, 0, 0.8, -D - 0.12);
  const cabinet: any = new THREE.MeshBasicNodeMaterial();
  cabinet.fog = false;
  cabinet.colorNode = spill.mul(vec3(0.6, 0.5, 0.42)).mul(exp(positionWorld.y.mul(5)).mul(0.016).add(0.0025));
  const box = put(new THREE.BoxGeometry(W + 0.05, 0.8, D + 0.06), cabinet, 0, -0.4 - TANK.glass, -D / 2);

  // Rimless glass: only its polished edges and the water line are visible.
  const edge: any = new THREE.MeshBasicNodeMaterial();
  edge.fog = false; // Looking into the cut edge: dark green through 12 mm of glass, a bright hairline where each corner is ground, uneven along its length.
  const across = (k: any) => smoothstep(0.1, 0, k).add(smoothstep(0.93, 1, k).mul(0.7)),
    pane = (k: any, along: any) =>
      (lights.rgb as any).mul(
        mix(vec3(0.004, 0.013, 0.013), vec3(0.03, 0.06, 0.056), across(k)).mul(
          sin(along.mul(7))
            .mul(0.22)
            .add(sin(along.mul(17.3).add(1)).mul(0.12))
            .add(0.8),
        ),
      );
  edge.colorNode = pane(uv().y, positionWorld.x);
  const upright: any = new THREE.MeshBasicNodeMaterial();
  upright.fog = false;
  upright.colorNode = pane(
    positionWorld.x
      .abs()
      .sub(W / 2)
      .div(TANK.glass),
    positionWorld.y,
  );
  const g = TANK.glass,
    rim = group.children.length;
  put(new THREE.BoxGeometry(W + 2 * g, 0.0016, g), edge, 0, H, g / 2);
  for (const x of [-1, 1]) put(new THREE.BoxGeometry(g, H, 0.002), upright, x * (W / 2 + g / 2), H / 2, g);
  put(new THREE.BoxGeometry(W + 2 * g, g, 0.002), edge, 0, -g / 2, g);
  const line: any = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  line.fog = false;
  // The meniscus: water climbs the glass by 2-3 mm and catches the lamp here and there.
  const lap = sin(positionWorld.x.mul(31).add(time.mul(0.9)))
    .add(sin(positionWorld.x.mul(83).sub(time.mul(1.7))))
    .add(sin(positionWorld.x.mul(14).sub(time.mul(0.5))))
    .mul(0.16)
    .add(0.42)
    .clamp(0.08, 1);
  line.colorNode = (lights.rgb as any).mul(0.5);
  line.opacityNode = smoothstep(0, 0.5, uv().y)
    .mul(smoothstep(1, 0.5, uv().y))
    .mul(lap);
  put(new THREE.PlaneGeometry(W, 0.0032), line, 0, Y + 0.001, 0.0004).layers.set(VIEWER_ONLY);
  // Above the water line you look through dry glass at the inside of the back pane.
  const dry: any = new THREE.MeshBasicNodeMaterial();
  dry.fog = false;
  dry.colorNode = (lights.rgb as any).mul(vec3(0.008, 0.012, 0.018));
  put(new THREE.PlaneGeometry(W, H - Y), dry, 0, (H + Y) / 2, -0.0005);

  const glass = group.children.slice(rim) as THREE.Mesh[],
    shade = group.children.length;
  // Lamp: a slim aluminium bar with its emitters.
  const metal = room({ color: 0x32363b, roughness: 0.42, metalness: 0.0 }),
    lampY = Y + 0.2;
  put(new THREE.BoxGeometry(0.98, 0.022, 0.17), metal, 0, lampY + 0.014, -D / 2);
  const led: any = new THREE.MeshBasicNodeMaterial();
  led.fog = false;
  led.colorNode = (lights.rgb as any).mul(5);
  for (const x of lights.xs)
    put(new THREE.CylinderGeometry(0.035, 0.035, 0.003, 32), led, x, lampY + 0.002, -D / 2);
  const arm = (x: number) =>
    put(new THREE.CylinderGeometry(0.0018, 0.0018, 1.2, 8), metal, x, lampY + 0.62, -D / 2);
  arm(-0.42);
  arm(0.42);

  const lamp = group.children.slice(shade) as THREE.Mesh[];
  // Marine snow: specks and pump microbubbles. In the tank photo they are plainly there even from across the room.
  const N = 1500,
    sm: any = new (InTank(THREE.SpriteNodeMaterial as any) as any)({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  const h = (k: number) => hash(instanceIndex.add(k * 977));
  const at = Fn(() => {
    const t = time.mul(0.012),
      p = vec3(h(1), h(2), h(3)).toVar();
    return vec3(
      fract(p.x.add(t.mul(h(4).sub(0.35))))
        .sub(0.5)
        .mul(W * 0.97),
      fract(p.y.sub(t.mul(h(5).mul(0.5))))
        .mul(Y * 0.96)
        .add(0.01),
      fract(p.z.add(sin(time.mul(0.13).add(h(6).mul(6.28))).mul(0.012)))
        .mul(-D * 0.96)
        .sub(0.005),
    );
  })();
  const spot = varying(at) as any;
  sm.fog = false;
  sm.positionNode = at;
  sm.scaleNode = h(7).pow(5).mul(0.0011).add(0.0003);
  sm.colorNode = Fn(() => {
    const r = length(uv().sub(0.5)).mul(2);
    return vec4(
      (lights.rgb as any).mul(1.3).mul((lights.caustic(spot, 0) as any).x.pow(1.5)),
      smoothstep(1, 0.2, r),
    );
  })();
  const snow: any = new THREE.Sprite(sm);
  snow.count = N;
  snow.frustumCulled = false;
  snow.layers.set(VIEWER_ONLY);
  group.add(snow);

  return { group, mirrors, snow, parts: { panes, back, wall: card, cabinet: box, glass, lamp } };
}
