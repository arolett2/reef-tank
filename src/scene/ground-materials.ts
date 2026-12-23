// What the ground looks like: the materials of sand, of loose chips and of live rock.
import * as THREE from 'three/webgpu';
import {
  attribute,
  cross,
  dot,
  float,
  hash,
  instanceIndex,
  mix,
  normalLocal,
  normalMap,
  normalView,
  normalize,
  positionLocal,
  positionView,
  smoothstep,
  texture,
  triplanarTexture,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import { living, pigment } from '../render/living-material';
import type { ShaderNode } from '../render/tsl';
import type { ReefLights } from '../render/water';
import type { Piece } from '../util/glb';

/** A colour picture as linear light. Pictures are loaded without conversion (see util/glb.ts). */
const srgb = (map: THREE.Texture): ShaderNode => (texture(map).rgb as ShaderNode).pow(2.2);

/**
 * Tilts a view-space normal by a height in metres, using screen derivatives (Mikkelsen's surface
 * gradient).
 */
const carve = (normal: ShaderNode, height: ShaderNode): ShaderNode => {
  const positionDx = positionView.dFdx();
  const positionDy = positionView.dFdy();
  const tangentX: ShaderNode = cross(positionDy, normal);
  const tangentY: ShaderNode = cross(normal, positionDx);
  const det: ShaderNode = dot(positionDx, tangentX).toVar();
  const slope = tangentX.mul(height.dFdx()).add(tangentY.mul(height.dFdy()));
  return normalize(det.abs().mul(normal).sub(det.sign().mul(slope)));
};

/** Light left after `deep` millimetres, if it fades to a third over `reach` millimetres. */
const fade = (deep: ShaderNode, reach: number): ShaderNode =>
  deep
    .max(0)
    .mul(-1 / reach)
    .exp();

/**
 * Colour left in the sand right against a foot: less light gets in there, and fine brown dirt settles
 * between the grains.
 */
const CONTACT_SHADE = vec3(0.12, 0.1, 0.08);

/** Sand for the bed or for loose grains. */
export const sandMaterial = (piece: Piece) => {
  const clean = piece.map ? srgb(piece.map) : vec3(0.6, 0.55, 0.47);
  // Only the bed knows how near things stand to it; loose grains keep their colour.
  const colour: ShaderNode = piece.geometry.hasAttribute('contact')
    ? clean.mul(mix(vec3(1), CONTACT_SHADE, varying(attribute('contact', 'float'))))
    : clean;
  // Against the glass we see a cut through the bed: light soaks a few millimetres down between the
  // grains and fades. `deep` = mm below the surface, -1 on top.
  const deep: ShaderNode = varying(
    piece.geometry.hasAttribute('deep') ? attribute('deep', 'float') : float(-1),
  );
  const cut: ShaderNode = smoothstep(-0.5, 0, deep);
  // Two exponentials: the larger part of the light fades over 4.5 mm, the rest over 22 mm.
  const soak = fade(deep, 4.5).mul(0.62).add(fade(deep, 22).mul(0.26));
  return living({
    color: colour,
    tissue: colour,
    thicknessMM: float(12),
    softShadowMM: mix(float(0.4), deep.add(3), cut),
    scatter: cut.mul(soak),
    wrap: 0.15,
    roughness: float(0.92),
    normal: piece.normalMap ? normalMap(texture(piece.normalMap), vec2(1, 1)) : undefined,
  });
};

/** Loose chips, each with its own shade between dark rock and pale sand. */
export const chipMaterial = (chip: Piece, kind: number) => {
  const material = sandMaterial(chip);
  const own: ShaderNode = varying(hash(instanceIndex.add(kind * 131)));
  material.colorNode = (material.colorNode as ShaderNode).mul(
    mix(vec3(0.42, 0.35, 0.31), vec3(1.0, 0.98, 0.95), own.pow(0.7)),
  );
  return material;
};

/**
 * Live rock with coralline algae and dust. The baked maps hold about 0.15 mm per texel; the tiling
 * `grain` carries the surface below that, fading out with distance. The light models do
 * without it: pass null.
 */
export const rockMaterial = (piece: Piece, lights: ReefLights, grain: THREE.Texture | null) => {
  // Baked per vertex: r coralline algae, g dust on faces that look up, b crevice, a ambient
  // occlusion.
  const mask: ShaderNode = varying(attribute('mask', 'vec4'));
  const base = piece.map ? srgb(piece.map) : vec3(0.3, 0.26, 0.2);
  const grainAt = (scale: number): ShaderNode =>
    grain
      ? triplanarTexture(texture(grain), null as any, null as any, float(scale), positionLocal, normalLocal).r
      : float(0.5);
  const fine = grainAt(11);
  const coarse = grainAt(3.2);
  const cut = fine.sub(0.55).mul(1.3).add(coarse.sub(0.55).mul(1.0)).add(1).clamp(0.35, 1.6);
  const algae: ShaderNode = smoothstep(0.35, 0.7, mask.r);
  const baked: ShaderNode = piece.normalMap ? normalMap(texture(piece.normalMap), vec2(1, 1)) : normalView;
  const dust = smoothstep(0.75, 1, mask.g).mul(0.18);
  // Wet live rock photographs paler than the dry scan.
  const color = mix(base.mul(1.35), vec3(0.46, 0.41, 0.33), dust).mul(cut);
  return living({
    color,
    glow: pigment(lights, 'orange').mul(algae).mul(0.06),
    tissue: base.mul(algae).mul(0.5),
    thicknessMM: float(6),
    softShadowMM: float(0.6),
    scatter: float(0.03),
    wrap: 0.1,
    ao: mask.a.mul(cut.min(1)),
    roughness: mix(float(0.88), float(0.62), algae),
    normal: grain ? carve(baked, fine.mul(0.0007).add(coarse.mul(0.0016))) : baked,
  });
};
