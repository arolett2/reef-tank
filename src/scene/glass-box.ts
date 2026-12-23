// The tank itself: rimless glass, of which only the polished edges and the water line are visible, and
// the painted back pane.
import * as THREE from 'three/webgpu';
import { float, mix, positionWorld, sin, smoothstep, uv, vec3 } from 'three/tsl';
import { flow } from '../life-flow';
import { InTank } from '../render/glass';
import { VIEWER } from '../render/layers';
import { kit, on } from '../render/stage';
import type { ShaderNode } from '../render/tsl';
import type { TankContext } from './part';
import { SIDES, dryMaterial, pieceAt, roomLight } from './shell-piece';

const TankStandardMaterial = InTank(THREE.MeshStandardNodeMaterial);

/** The back pane, painted dark blue on the outside. */
export function buildBack({ size }: TankContext) {
  const { width, depth, water } = size;
  const paint = new TankStandardMaterial({ color: 0x060b14, roughness: 1 });
  // Two wide lamps and a tank full of scattered light leave only faint shadows back there.
  const receivedShadow = (shadow: ShaderNode): ShaderNode => {
    const faint: ShaderNode = mix(float(0.62), float(1), shadow);
    return kit.in ? faint.sub(1).mul(on('shadow')).add(1) : faint;
  };
  // three's types leave out the argument
  paint.receivedShadowNode = receivedShadow as () => THREE.Node;
  const back = pieceAt([0, water / 2, -depth], new THREE.PlaneGeometry(width, water, 64, 32), paint);
  back.receiveShadow = true;
  return back;
}

/**
 * Colour looking into a cut edge: dark green through 12 mm of glass, a bright hairline where each corner
 * is ground, uneven along its length. `across` runs 0 to 1 over the thickness, `along` is in metres.
 */
function cutGlass({ lights }: TankContext, across: ShaderNode, along: ShaderNode): ShaderNode {
  const hairline = smoothstep(0.1, 0, across).add(smoothstep(0.93, 1, across).mul(0.7));
  const uneven = sin(along.mul(7))
    .mul(0.22)
    .add(sin(along.mul(17.3).add(1)).mul(0.12))
    .add(0.8);
  return lights.glowRGB
    .mul(mix(vec3(0.004, 0.013, 0.013), vec3(0.03, 0.06, 0.056), hairline).mul(uneven))
    .add(roomLight.mul(mix(0.12, 1, hairline)).mul(uneven));
}

/** The cut edges that face the visitor: above, below and at both sides of the front pane. */
function buildEdges(context: TankContext) {
  const { width, height, glass } = context.size;
  const level = dryMaterial();
  level.colorNode = cutGlass(context, uv().y, positionWorld.x);
  const upright = dryMaterial();
  const acrossUpright = positionWorld.x
    .abs()
    .sub(width / 2)
    .div(glass);
  upright.colorNode = cutGlass(context, acrossUpright, positionWorld.y);

  const outerWidth = width + 2 * glass;
  const top = pieceAt([0, height, glass / 2], new THREE.BoxGeometry(outerWidth, 0.0016, glass), level);
  const sides = SIDES.map((side) =>
    pieceAt(
      [side * (width / 2 + glass / 2), height / 2, glass],
      new THREE.BoxGeometry(glass, height, 0.002),
      upright,
    ),
  );
  const bottom = pieceAt([0, -glass / 2, glass], new THREE.BoxGeometry(outerWidth, glass, 0.002), level);
  return { top, all: [top, ...sides, bottom] };
}

/** The meniscus: water climbs the glass by 2-3 mm and catches the lamp here and there. */
function buildWaterLine({ size, lights }: TankContext) {
  const material = dryMaterial({ transparent: true, depthWrite: false });
  const lap = sin(positionWorld.x.mul(31).add(flow.time.mul(0.9)))
    .add(sin(positionWorld.x.mul(83).sub(flow.time.mul(1.7))))
    .add(sin(positionWorld.x.mul(14).sub(flow.time.mul(0.5))))
    .mul(0.16)
    .add(0.42)
    .clamp(0.08, 1);
  material.colorNode = lights.glowRGB.mul(0.5);
  material.opacityNode = smoothstep(0, 0.5, uv().y)
    .mul(smoothstep(1, 0.5, uv().y))
    .mul(lap);
  const line = pieceAt(
    [0, size.water + 0.001, 0.0004],
    new THREE.PlaneGeometry(size.width, 0.0032),
    material,
  );
  line.layers.set(VIEWER);
  return line;
}

/** Above the water line you look through dry glass at the inside of the back pane. */
function buildDryStrip({ size, lights }: TankContext) {
  const { width, height, water } = size;
  const material = dryMaterial();
  material.colorNode = lights.glowRGB.mul(vec3(0.008, 0.012, 0.018));
  return pieceAt(
    [0, (height + water) / 2, -0.0005],
    new THREE.PlaneGeometry(width, height - water),
    material,
  );
}

/** Returns the top edge of the front pane, and everything that is seen of the glass, that edge included. */
export function buildGlass(context: TankContext) {
  const edges = buildEdges(context);
  return {
    topEdge: edges.top,
    pieces: [...edges.all, buildWaterLine(context), buildDryStrip(context)],
  };
}
