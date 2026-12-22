# Rendering note: Three.js 0.187.0, WebGPURenderer, TSL

Written 2026-12-21. For the builder of M1.

**How facts are marked**
- `[src path:line]`: read in the installed 0.187.0 package. Paths are relative to `node_modules/three/`. The same file is at `https://raw.githubusercontent.com/mrdoob/three.js/r187/<path>`.
- `[ex name]`: read in the official example, `https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/<name>.html`.
- **[ran]**: run on 2026-12-21 against 0.187.0 with real WebGPU (Chromium pane, M5 Pro, 1280 × 720, synthetic scene), number checked by reading pixels back.
- **derived**: maths done here. **estimate**: judgement, not measured.

**Conventions**: metres; front pane is the plane z = 0; water is z < 0; the eye is at z > 0; water surface at y = H. Imports are `three/webgpu` (classes), `three/tsl` (functions), `three/addons/...`.

## Read this first

1. Put refraction in `setupPositionView()`, not in `positionNode`. World position stays true, so shadows, caustics and fluorescence need no correction. **[ran]**
2. Fluorescence belongs in `LightingModel.direct()`. Its `lightColor` already contains shadow, caustic and falloff. **[ran]**
3. Do not make the water a shadow caster with `castShadowNode` (the method in `webgpu_caustics`). It erases every shadow below the water. **[ran]** Use the light's `colorNode`.
4. Stock `velocity` ignores refraction. Use one custom velocity node for the pass and for TRAA. **[ran]**
5. Summing GPU timestamps overstates frame cost several times over on this Mac. **[ran]** Do not use the sum as the 60 fps gate.
6. From the front, the water underside and the side panes are always full mirrors at normal viewing angles (derived, section 6). They matter to the look and each costs a scene render.

## 1. Fluorescence on the physical / SSS material

**Path of the light** `[src src/nodes/lighting/AnalyticLightNode.js:54,225]` `[src src/nodes/lighting/LightsNode.js:303]`

`light.colorNode or colour × intensity` → `× shadowNode` → `× distance and cone falloff` (point/spot) → `× projected colorNode` (spot) → `lightingModel.direct({ lightDirection, lightColor, lightNode, reflectedLight }, builder)`

So `lightColor.b` in `direct()` is the blue light arriving, before the N·L term.

| Hook | Use for fluorescence? | Why |
|---|---|---|
| `LightingModel.direct` | Yes | Has everything, per light |
| `material.receivedShadowNode` (a **function** `node => node`) | No | Sees shadow only, not colour or falloff `[src src/nodes/lighting/ShadowNode.js:623]` |
| `material.castShadowNode` | No | Colours the shadow this object casts |
| `emissiveNode` | No | Added after lighting, knows nothing about shadow |

`SSSLightingModel` is not exported `[src src/materials/nodes/MeshSSSNodeMaterial.js:12]`, so wrap the instance that `super.setupLightingModel()` returns.

```js
import * as THREE from 'three/webgpu';
import { float, normalView } from 'three/tsl';

export class CoralMaterial extends InTank( THREE.MeshSSSNodeMaterial ) {   // InTank: section 5
  static get type() { return 'CoralMaterial'; }        // required, see traps
  constructor( p ) {
    super();
    this.fluorColorNode = null;                        // vec3: linear emission colour × yield × mask
    this.fluorWrapNode = float( 0.3 );
    this.setValues( p );
  }
  setupLightingModel( builder ) {
    const model = super.setupLightingModel( builder );
    if ( this.fluorColorNode === null ) return model;
    const { fluorColorNode: F, fluorWrapNode: w } = this;
    const direct = model.direct, indirectDiffuse = model.indirectDiffuse;
    model.direct = function ( d, b ) {
      const wrap = normalView.dot( d.lightDirection ).add( w ).div( w.add( 1 ) ).saturate();
      d.reflectedLight.directDiffuse.addAssign( F.mul( d.lightColor.b ).mul( wrap ).mul( 1 / Math.PI ) );
      direct.call( this, d, b );
    };
    model.indirectDiffuse = function ( b ) {           // ambient blue; AO is applied after this
      const { irradiance, reflectedLight } = b.context;
      reflectedLight.indirectDiffuse.addAssign( F.mul( irradiance.b ).mul( 1 / Math.PI ) );
      indirectDiffuse.call( this, b );
    };
    return model;
  }
}
```

**[ran]** Pure blue light of 3, black base colour, green fluorescence 1, wrap 0. Lit: G = 0.9549 (theory 3/π = 0.9549). Under a 0.25 light modulator: 0.2387. In shadow: 0.0000.

**Traps**
- The program cache key is `type` plus the material's own node properties `[src src/materials/nodes/NodeMaterial.js:428]`. An override without its own `type` can share a shader with the stock material. Keep extra inputs as node properties on the material.
- Image-based light goes into `iblIrradiance`, not `irradiance`, so the code above ignores it. Add it if the room environment is meant to excite coral.
- `transmission > 0` replaces diffuse light, fluorescence included, with the backdrop `[src src/nodes/lighting/LightsNode.js]`. Do not use transmission on coral.
- Rec. 709 luminance weights are 0.7152 for green and 0.0722 for blue, so green yield 1 looks about ten times brighter than the blue that caused it. Start yields around 0.1 to 0.5 (estimate).
- `.b` is a stand-in for the excitation band. Violet LED channels must be folded into blue.

**Cost**: a few multiplies per light (estimate: negligible beside the BRDF).

## 2. Thickness-map subsurface

`MeshSSSNodeMaterial` `[src src/materials/nodes/MeshSSSNodeMaterial.js]` `[ex webgpu_materials_sss]`. The term per light is

`(pow(saturate(V · −normalize(L + N·distortion)), power) · scale + ambient) · thicknessColor · attenuation · lightColor`

| Property | Default | Example value |
|---|---|---|
| `thicknessColorNode` | `null` (off) | `texture(thicknessTex).mul(vec3(.5,.3,0))` |
| `thicknessDistortionNode` | 0.1 | 0.1 |
| `thicknessAmbientNode` | 0 | 0.4 |
| `thicknessAttenuationNode` | 0.1 | 0.8 |
| `thicknessPowerNode` | 2 | 2 |
| `thicknessScaleNode` | 10 | 16 |

```js
m.thicknessColorNode = texture( thinness ).r.mul( tissueColor );   // white = thin
```

**Traps**
- The map is **thinness**: brighter lets more light through. Invert a Blender thickness bake. Keep it linear (`NoColorSpace`).
- `lightColor` includes the shadow. The side of a polyp facing the camera is in the polyp's own shadow, so back-lighting goes black exactly where it should glow. Fix to try first: `material.receivedShadowPositionNode = positionWorld.add( dirToLightWorld.mul( bakedThickness ) )`. That moves the lookup past the tissue. It applies to all shadowing lights and all terms, so keep the offset at tissue thickness or contact shadows go. Not run.
- The material passes only six feature flags to its lighting model. Retroreflection and diffuse roughness are dropped without warning.
- This is a view-dependent trick, not diffusion. It has no blur across shadow edges. `fluorWrapNode` hides part of that.

**Cost**: one texture fetch plus one `pow` per light (estimate).

## 3. Polyps

**Order inside the vertex stage** `[src src/materials/nodes/NodeMaterial.js, setupPosition]`: morph → skinning → displacement map → batch → instance matrix → `positionNode`. With `InstancedMesh`, `positionLocal` is therefore already instance-transformed when `positionNode` runs. Easier: plain `Mesh` with `mesh.count = N` and your own storage buffer.

```js
const roots = instancedArray( dataVec4, 'vec4' );      // xyz root, w phase; add a second buffer for normal/scale
const swayAt = ( t, ph, h ) => vec3( sin( t.mul( 1.7 ).add( ph ) ), 0, sin( t.mul( 1.1 ).add( ph.mul( 1.3 ) ) ) ).mul( h.mul( h ) );
m.positionNode = Fn( () => {
  const p = roots.element( instanceIndex );
  const h = positionGeometry.y.div( POLYP_H ).saturate();
  positionPrevious.assign( positionGeometry.add( swayAt( tPrev, p.w, h ).mul( AMP ) ).add( p.xyz ) );
  return positionGeometry.add( swayAt( tNow, p.w, h ).mul( AMP ) ).add( p.xyz );
} )();
```

- `tNow` and `tPrev` are your own uniforms: copy now to previous each frame, then advance.
- **Velocity**: nothing sets `positionPrevious` for a custom `positionNode`. Forget it and TRAA smears every moving tip. No official example that I read does this; the technique comes from how `Instance.js` and `Skinning.js` do it. Compiles and runs **[ran]**; the resulting tip velocity was not measured.
- **Shadows**: the shadow pass copies `positionNode` automatically `[src src/renderers/common/Renderer.js:3756]`. Override only with `castShadowPositionNode`.
- **Normals**: assign `normalLocal` inside the same `Fn` when the bend is large (pattern in section 8).
- **Culling**: set `mesh.frustumCulled = false`, or give the mesh a real `boundingSphere`. A tiny polyp geometry is otherwise culled by its own bounds at the origin.
- **Limits**: this device reported 8 storage buffers in the vertex stage, 8 per stage and 8 vertex buffers, without asking **[ran]**. `webgpu_compute_water` and `webgpu_compute_birds` request `requiredLimits: { maxStorageBuffersInVertexStage: 2 or 3 }`. Do the same; the request fails outright if the adapter cannot meet it.

**Level of detail on the GPU** (indirect structure from `[ex webgpu_struct_drawindirect]`)

```js
const args = new THREE.IndirectStorageBufferAttribute( new Uint32Array( [ geo.index.count, 0, 0, 0, 0 ] ), 5 );
geo.setIndirect( args );
const A = storage( args, struct( { indexCount: 'uint', instanceCount: { type: 'uint', atomic: true },
  firstIndex: 'uint', baseVertex: 'uint', firstInstance: 'uint' }, 'DrawArgs' ), 1 );
const visible = instancedArray( N, 'uint' );
const reset = Fn( () => { atomicStore( A.element( 0 ).get( 'instanceCount' ), uint( 0 ) ); } )().compute( 1 );
const cull = Fn( () => {
  const p = roots.element( instanceIndex );
  If( p.xyz.distance( eye ).lessThan( far ), () => {
    visible.element( atomicAdd( A.element( 0 ).get( 'instanceCount' ), uint( 1 ) ) ).assign( instanceIndex );
  } );
} )().compute( N );
// in positionNode: const p = roots.element( visible.element( instanceIndex ) );
```

**[ran]** 4,000 polyps: GPU wrote 606 instances, CPU count was 606.

| Level | Suggested use (estimates, tune in M1) | Triangles |
|---|---|---|
| Near | Polyp taller than about 40 px | 300 to 800 |
| Mid | 8 to 40 px | 40 to 100 |
| Far | under 8 px | none: normal map on the coral |

- One mesh, one args buffer and one `visible` buffer per level. Fade with a dithered `maskNode` over a distance band; TRAA resolves the dither.
- Order in `visible` changes every frame. Derive all motion from the polyp's own id, never from its slot.
- The shadow pass draws the same culled list. Cull with a margin, or shadows from polyps just off screen vanish.
- Polyps are drawn in every pass: pre-pass, main, each shadow map, each mirror. That multiplier is the real cost. Leave them out of mirrors (section 6).

## 4. Water height field and caustics

**Simulation** `[ex webgpu_compute_water]`: 128 × 128, two ping-pong height buffers and one previous-height buffer, `.computeKernel([16,16])`, dispatched `[8,8,1]`. Same scheme written directly:

`h' = (2h − h_prev + k·laplacian(h))·damping + sources`, stable for k ≤ 0.5 (derived, 2D explicit wave equation). Run on a fixed time step, not once per frame. The clamped border reflects waves like glass.

Then bake height and slope into a `StorageTexture` (`HalfFloatType`), so the water mesh, caustics and mirror ripple all use one filtered fetch:

```js
textureStore( surf, uvec2( x, y ), vec4( h, dhdx, dhdz, 1 ) ).toWriteOnly();
```

**Caustics**: draw a grid the size of the water surface, move each vertex to where its refracted ray lands, and output the ratio of areas with additive blending. No official example does this; both caustic examples project a stock JPEG.

```js
const q = uv(), g = texture( surf, q, 0 ).yz;                     // explicit level 0: vertex stage
const N  = vec3( g.x.negate(), 1, g.y.negate() ).normalize();
const L0 = refract( Lair, vec3( 0, 1, 0 ), 1 / 1.34 ), L1 = refract( Lair, N, 1 / 1.34 );
const land = ( L ) => L.xz.div( L.y.negate() ).mul( depth );      // depth below surface for this layer
const q1 = q.add( land( L1 ).sub( land( L0 ) ).div( SIZE ) );     // relative to the undisturbed ray
const p0 = varying( q ), p1 = varying( q1 );
m.vertexNode = vec4( q1.mul( 2 ).sub( 1 ).mul( vec2( 1, - 1 ) ), 0, 1 );
const area = ( p ) => { const a = dFdx( p ), b = dFdy( p ); return a.x.mul( b.y ).sub( a.y.mul( b.x ) ).abs(); };
m.fragmentNode = vec4( vec3( area( p0 ).div( area( p1 ).max( 1e-7 ) ).min( 40 ) ), 1 );
// NodeMaterial: AdditiveBlending, transparent, DoubleSide, forceSinglePass, no depth test or write; clear to black
```

**[ran]** A single Gaussian crest (5 mm high, σ 30 mm, 0.25 m deep) focuses to 2.33 (theory 2.38) at the right texel. Mean over the texture is 1.000, so energy is conserved.

**Project it onto everything** through the light:

```js
const h = float( H ).sub( positionWorld.y ).max( 0 );
const entry = positionWorld.xz.sub( Lw.xz.mul( h.div( Lw.y.negate() ) ) );   // Lw: travel direction in water
const c = texture( causticRT.texture, entry.sub( CENTER ).div( SIZE ).add( 0.5 ) ).r;
sun.colorNode = lightRGB.mul( c );                                 // DirectionalLight: a node
spot.colorNode = Fn( ( [ coord ] ) => vec3( c ) );                 // SpotLight: a Fn, multiplies the colour
```

- One texture is right for one depth. Bake three layers (for example 0.10, 0.25 and 0.45 m) and blend by `h`, with no pattern at `h = 0`. Compiled and ran **[ran]**; look not judged.
- `DirectionalLight.colorNode` **replaces** colour × intensity, so include your own intensity uniform. Set it before the first render: the light node reads it once in its constructor, and only spot lights include it in the cache key.
- `SpotLight.colorNode` is called as a function `[src src/nodes/lighting/SpotLightNode.js:145]`. Correct irradiance under refraction was checked at three points to three decimals **[ran]**.
- **The `castShadowNode` trap**: `webgpu_caustics` and `webgpu_volume_caustics` use `castShadowNode` with `shadowMap.transmitted = true`. A water sheet used that way is the first thing the light hits, so the shadow map holds only the water. **[ran]** Under a block: 0.955 with the sheet (same as lit), 0.000 without.
- **Lights under water**: shadow maps are straight lines, so use the in-water direction. For a small lamp at height a above the surface, place the light at H + 1.34·a (derived, near-vertical rays only). For a directional light use the refracted direction.
- Lamp size sets sharpness. Blur the caustic by about depth × lamp width ÷ lamp height (derived), with mipmaps or a small blur.

**Cost** (estimates): simulation and bake negligible; three 512² layers of a 256 × 128 grid well under 1 ms; three extra texture reads per lit pixel per light.

## 5. Apparent depth at the front pane

**Derivation.** Eye at distance e in front of the pane, point at depth d behind it, lateral distance r between them (measured along the pane). Let t = tan of the angle in air, n = 1.34. By Snell, the tangent in water is `t·g(t)`, where

`g(t) = 1 / sqrt( n² + (n² − 1)·t² )`

The ray must cover the lateral distance: **`f(t) = e·t + d·t·g(t) − r = 0`**. Squared out, this is a quartic; do not solve it in closed form. `f` is increasing and concave, and `t₀ = r / (e + d/n)` is at or below the root, so Newton climbs to it without overshoot, using `f' = e + d·n²·g³`.

**Where to draw the vertex**: same x and y, at **`z' = −d·g(t)`**. That point is on the air ray, so the pixel is exact. It keeps depth order along each view ray, leaves y unchanged (the water-surface clip plane still works), and gives d/n at normal incidence.

| Angle in air | Angle in water | Apparent ÷ true depth |
|---|---|---|
| 0° | 0° | 0.746 |
| 30° | 21.9° | 0.697 |
| 45° | 31.8° | 0.621 |
| 60° | 40.3° | 0.489 |
| 75° | 46.1° | 0.279 |

Worst error in `z'` over d = 0.02 to 0.6 m and r = 0.05 to 1.0 m (derived numerically):

| Eye to pane | Newton 1 | Newton 2 | **Newton 3** | Fixed point, 4 steps |
|---|---|---|---|---|
| 0.05 m | 47 mm | 3.2 mm | **0.013 mm** | 22 mm |
| 0.15 m | 12 mm | 0.24 mm | **0.0001 mm** | 3.1 mm |
| 0.5 m | 0.24 mm | < 0.001 mm | **0** | 0.008 mm |

Use three Newton steps. Glass of thickness τ and index n_g only adds `τ·t / sqrt( n_g² + (n_g² − 1)·t² )` to `f`; left out here.

```js
export const apparentWorld = Fn( ( [ P, E ] ) => {
  const n2 = 1.34 * 1.34, k = n2 - 1;
  const d = P.z.negate().max( 0 ).toVar(), e = E.z.max( 1e-3 ).toVar();
  const r = P.xy.sub( E.xy ).length().toVar();
  const t = r.div( e.add( d.div( 1.34 ) ) ).toVar();
  for ( let i = 0; i < 3; i ++ ) {                       // unrolled at build time
    const g = t.mul( t ).mul( k ).add( n2 ).inverseSqrt();
    t.subAssign( e.mul( t ).add( d.mul( t ).mul( g ) ).sub( r ).div( e.add( d.mul( n2 ).mul( g ).mul( g ).mul( g ) ) ) );
  }
  const g = t.mul( t ).mul( k ).add( n2 ).inverseSqrt();
  return vec3( P.xy, select( P.z.lessThan( 0 ), d.mul( g ).negate(), P.z ) );
}, { P: 'vec3', E: 'vec3', return: 'vec3' } );

export const InTank = ( Base ) => class extends Base {
  static get type() { return 'InTank' + Base.type; }
  get isInTank() { return true; }
  setupPositionView() {
    const P = modelWorldMatrix.mul( positionLocal ).xyz;
    return cameraViewMatrix.mul( vec4( apparentWorld( P, cameraPosition ), 1 ) ).xyz;
  }
  setup( builder ) {                                     // point and spot lights must use the true position
    builder.context.positionView = cameraViewMatrix.mul( vec4( positionWorld, 1 ) ).xyz;
    super.setup( builder );
  }
};
```

**[ran]** Dot at (0.35, 0.10, −0.45), eye at (0.1, 0.3, 0.5): drawn at pixel (1000.16, 477.80). Independent Snell solve: (1000.20, 477.81). Without refraction: (961.43, 446.42).

| System | What happens | Action |
|---|---|---|
| Shadow maps | Override material is a plain `NodeMaterial`, so it draws true positions; lookup uses `positionWorld` | None **[ran]** |
| Point/spot lights | `getLightVector` reads `context.positionView` first `[src src/nodes/lighting/AnalyticLightNode.js:158]` | Set it, as above **[ran]** |
| Highlights | `positionViewDirection` is the air ray, not the water ray | Accept in M1; highlights sit slightly off |
| Frustum culling | Tests true position. Points shift outward from the eye's foot on the pane, so an oblique view can cull something that should show | Grow bounds: `radius += d·(1 − g)` at the widest angle. `mesh.boundingSphere` (local space) overrides the geometry's `[src src/math/Frustum.js:148]` |
| Depth buffer | Holds apparent depth | Right for sorting and depth of field. For water absorption use path length `d / cos(water angle)` from `positionWorld`, not depth |
| AO | Rebuilds squashed positions but uses true normals | Expect slight over-darkening at depth (estimate); check in M1 |
| Velocity | Stock node uses `modelViewMatrix × positionLocal` `[src src/nodes/accessors/VelocityNode.js:175]` | Custom node, section 7 |
| Raycasting | CPU meshes are at true positions | Bend the ray, below |
| Straight edges | They become curves, but triangles stay straight | Tessellate (table below) |
| Objects outside the water | Room, light fixture, anything above the water line | Use plain materials, not `InTank` |

Error of a straight 1.2 m edge at 0.6 m depth, 1440p, 40° vertical field (derived):

| Segments | Eye 0.3 m | Eye 0.8 m |
|---|---|---|
| 1 | 53 px | 6.4 px |
| 8 | 1.6 px | 0.2 px |
| 32 | 0.1 px | 0.01 px |

Use at least 32 segments across the tank for sand, back wall, panes and water.

```js
function bendRay( ray ) {                                // THREE.Ray in world space, eye in air
  const o = ray.origin, d = ray.direction;
  if ( o.z <= 0 || d.z >= 0 ) return ray;
  o.addScaledVector( d, - o.z / d.z );
  const x = d.x / 1.34, y = d.y / 1.34;
  d.set( x, y, - Math.sqrt( 1 - x * x - y * y ) );
  return ray;
}
```

Raycasting still misses GPU displacement, so pick fish and polyps with proxy spheres. `bendRay` agrees with the Newton solve in a one-ray numeric check; not run in a scene.

**Limits**: valid only for sight lines through the front pane. Keep the camera from seeing in through a side pane or over the rim. Keep the eye at least 5 cm from the glass.

## 6. Mirrors: water underside and side panes

**When is it a mirror?** Critical angle asin(1/1.34) = 48.3°; reflectance at normal incidence ((n−1)/(n+1))² = 0.021 (derived). Seen through the front pane, a sight line reaches the water surface at more than 48.3° unless it climbs steeper than about 63° in air. The same holds sideways for the side panes; flat glass between water and air does not change it. So for a normal seated view **both are full mirrors**, and Fresnel blending matters only at ripples and extreme angles.

`reflector( { target, resolutionScale, bounces, generateMipmaps, depth, samples } )` `[src src/nodes/utils/ReflectorNode.js]` `[ex webgpu_reflection]`

```js
const mirror = reflector( { resolutionScale: 0.5, bounces: false } );
mirror.target.position.set( 0, H, zMid );
mirror.target.rotation.x = Math.PI / 2;                  // target's +Z must face the viewer's side: here, down
scene.add( mirror.target );
mirror.uvNode = mirror.uvNode.add( slope.mul( strength ) );   // ripple
const m = new ( InTank( THREE.MeshBasicNodeMaterial ) )();
m.colorNode = mirror;
```

**Refraction and reflection combine correctly.** The mirrored camera has the same distance to z = 0, because the top and side planes are perpendicular to the front pane, so `apparentWorld` works unchanged inside the reflector render. **[ran]** Reflected dot at (732.46, 98.46); predicted (732.41, 98.37). This does not hold for a mirror on the back wall.

**Traps**
- `bounces: true` is the default and updates per render call. With a pre-pass the mirror renders **twice** per frame. `false` renders it once. **[ran]**
- Shadow maps update once per camera per frame `[src src/nodes/lighting/ShadowNode.js:810]`, so each mirror re-renders them. **[ran]** 2 shadow renders with `autoUpdate`, 1 after the fix: `light.shadow.autoUpdate = false`, then `light.shadow.needsUpdate = true` once per frame.
- Mirrors see each other with wrong content. Put mirror surfaces, polyps and particles on a layer that the virtual camera ignores: `mirror.reflector.getVirtualCamera( camera ).layers`.
- Reflected motion carries the mirror surface's velocity, so TRAA will ghost moving fish in it. Ripple hides some of this.

**Cost**: one more scene render per mirror. Three mirrors at half resolution is about 0.75 of a full-resolution frame in pixels, plus full vertex cost each time (derived). Plan: water surface live, side panes at 0.25 to 0.5 scale or updated on alternate frames.

## 7. Post-processing order

`RenderPipeline` is the 0.187.0 class `[src src/renderers/common/RenderPipeline.js]`. It applies tone mapping and output colour space last.

**Order: shadows and mirrors → pre-pass (normal, velocity, depth) → AO → main pass → TRAA → depth of field → bloom → tone map.**

| Step | Why there |
|---|---|
| AO before main | `builtinAOContext` feeds AO into the ambient term only, not over direct light or glow `[ex webgpu_postprocessing_ao]` |
| TRAA before depth of field | Blur and bloom then work on a stable image |
| Bloom after depth of field | Out-of-focus highlights bloom as discs |
| Tone map last | Everything above works on linear HDR |

```js
const vel = new TankVelocityNode();
const pre = pass( scene, camera );
pre.transparent = false;
pre.setMRT( mrt( { output: packNormalToRGB( normalView ), velocity: vel } ) );
pre.getTexture( 'output' ).type = THREE.UnsignedByteType;
const noLight = new THREE.Lighting(); noLight.enabled = false; pre.lighting = noLight;   // skip shading here
const depth = pre.getTextureNode( 'depth' );
const nrm = sample( ( u ) => unpackRGBToNormal( pre.getTextureNode().sample( u ) ) );

const gtao = ao( depth, nrm, camera );
gtao.resolutionScale = 0.5; gtao.radius.value = 0.03; gtao.useTemporalFiltering = true;
const main = pass( scene, camera );
main.contextNode = builtinAOContext( gtao.getTextureNode().sample( screenUV ).r );

const aa  = traa( main, depth, pre.getTextureNode( 'velocity' ), camera );
const dofN = dof( aa, pre.getViewZNode(), focusDistance, focusRange, bokehScale );
const pipe = new THREE.RenderPipeline( renderer );
pipe.outputNode = dofN.add( bloom( dofN, 0.2, 0.3, 1 ) ).context( { velocity: vel } );   // TRAA un-jitters this node
```

**Velocity that knows about the glass**

```js
export class TankVelocityNode extends THREE.VelocityNode {
  static get type() { return 'TankVelocityNode'; }
  constructor() {
    super();
    const u = ( v ) => uniform( v ).setGroup( renderGroup );
    this.eye = u( new THREE.Vector3() ); this.previousEye = u( new THREE.Vector3() ); this.view = u( new THREE.Matrix4() );
    this._m = new THREE.Matrix4();
  }
  update( frame ) {
    super.update( frame );
    this.view.value.copy( frame.camera.matrixWorldInverse );
    this.eye.value.setFromMatrixPosition( frame.camera.matrixWorld );
    this.previousEye.value.setFromMatrixPosition( this._m.copy( this.previousCameraViewMatrix.value ).invert() );
  }
  setup( builder ) {
    const see = builder.material.isInTank ? apparentWorld : ( P ) => P;
    const now = modelWorldMatrix.mul( positionLocal ).xyz;
    const was = this.previousModelWorldMatrix.mul( vec4( positionPrevious, 1 ) ).xyz;
    const a = varying( this.currentProjectionMatrix.mul( this.view ).mul( vec4( see( now, this.eye ), 1 ) ) );
    const b = varying( this.previousProjectionMatrix.mul( this.previousCameraViewMatrix ).mul( vec4( see( was, this.previousEye ), 1 ) ) );
    return sub( a.xy.div( a.w ), b.xy.div( b.w ) );
  }
}
```

**[ran]** Still camera with TRAA jitter: zero everywhere. Camera moved 4 mm: floor velocity (−0.00793, −0.00012) against (−0.00795, −0.00012) predicted. An object without `InTank` also matched.

**Traps**
- Use **one** velocity node per camera. Previous matrices are stored per camera and copied only into the first node updated that frame, so a second one goes stale `[src src/nodes/accessors/VelocityNode.js]`.
- `TRAANode` un-jitters `context.velocity` if present, else the stock `velocity` `[src examples/jsm/tsl/display/TRAANode.js:448]`. Hence the `.context(...)` call.
- No MSAA with TRAA: `antialias: false`.
- `TRAANode.depthThreshold` is 0.0005 in depth-buffer units, so its meaning depends on near and far. Tune it for a tank-sized range.
- GTAO defaults to radius 0.25 world units. In metres that is half the tank. AO also does nothing under pure direct light. For contact shadows look at `sss( depth, camera, light )` in `examples/jsm/tsl/display/SSSNode.js` (exists; not evaluated).
- `dof( node, viewZ, focusDistance, focalLength, bokehScale )`: distances are world units along view depth, **apparent** not true. `focalLength` is the distance over which blur reaches full, not a lens value. `bokehScale` is roughly a radius in full-resolution pixels, so scale it with output height. It takes 64 + 16 taps at half resolution, for near and far each. Radii above about 20 px will probably show gaps (estimate).
- Depth of field reads the current jittered depth. Watch for shimmer at in-focus edges.
- Transparent objects are missing from the pre-pass: no velocity, no depth of field, no AO. Keep polyps and coral opaque.
- If the frame is too slow: `taau( colour, depth, velocity, camera )` with `pass.setResolutionScale()` `[ex webgpu_upscaling_taau]`. Not tried with this pipeline.

## 8. Fish: bend in the vertex stage or skinned?

| | Vertex bend | `SkinnedMesh` |
|---|---|---|
| CPU per fish | A few uniforms, or none if instanced | Bone update and upload each frame |
| Previous pose for velocity | You write `positionPrevious` | Automatic `[src src/nodes/accessors/Skinning.js]` |
| Many copies | One draw | One skeleton each; `webgpu_skinning_instancing` relies on what its own comment calls a hack |
| Fins, jaw, eyes | Needs masks painted in vertex colours | Natural |
| Normals | You rotate them | Automatic |

**Recommendation**: vertex bend for the chromis group. For the clownfish pair and the tang, start with the bend plus fin masks, and move to skinning only if the fins look wrong. Three to five skeletons are cheap either way (estimate).

```js
const bend = ( p, nrm, phase ) => {                      // fish along +X, nose at +L/2
  const s = p.x.negate().div( L ).add( 0.5 ).saturate(); // 0 nose, 1 tail
  const a = amp.mul( s.mul( s ) ).mul( sin( s.mul( 5 ).sub( phase ) ) ).add( turn.mul( s ) ).toVar();
  const c = cos( a ), k = sin( a ), piv = float( L / 2 ), q = p.x.sub( piv );
  return { p: vec3( piv.add( q.mul( c ) ).add( p.z.mul( k ) ), p.y, p.z.mul( c ).sub( q.mul( k ) ) ),
           n: nrm && vec3( nrm.x.mul( c ).add( nrm.z.mul( k ) ), nrm.y, nrm.z.mul( c ).sub( nrm.x.mul( k ) ) ) };
};
m.positionNode = Fn( () => {
  positionPrevious.assign( bend( positionGeometry, null, phasePrev ).p );
  const r = bend( positionGeometry, normalGeometry, phase );
  normalLocal.assign( r.n );
  return r.p;
} )();
```

Compiled and ran **[ran]**; swimming look not judged. Integrate `phase` on the CPU from speed. Never use `time × frequency`: changing speed would make the phase jump. The normal is approximate because it ignores how the angle changes along the body. `webgpu_compute_birds` is a reference for flocking, not for swimming: it writes `vertexNode` directly, which would bypass the refraction hook.

## 9. Measuring frame time

```js
const renderer = new THREE.WebGPURenderer( { antialias: false, trackTimestamp: true } );
await renderer.init();                                   // renderer.backend.trackTimestamp is true if supported
// after each frame:
await renderer.resolveTimestampsAsync( 'render' );       // also in renderer.info.render.timestamp (ms)
await renderer.resolveTimestampsAsync( 'compute' );
```

- The pool returns the **sum of pass durations** `[src src/renderers/webgpu/utils/WebGPUTimestampQueryPool.js:226]`. On this GPU passes overlap. **[ran]** Sum 39 to 58 ms while submit-to-done was 5 to 7 ms for the same frames.
- Values came in steps of 0.0655 ms and small compute passes often read 0 **[ran]**.
- Per-pass numbers are fine for comparing before and after. They are not a budget.
- Resolve regularly. The pool holds 2,048 queries, which is 1,024 passes. This pipeline used about 30 passes per frame.

**Use for the plan's gate** (60 fps, 95% of frames under 20 ms):
1. The interval between animation-loop callbacks over the scripted camera move. Report p50, p95 and p99.
2. `const t = performance.now(); pipe.render(); renderer.backend.device.queue.onSubmittedWorkDone().then( … )` for GPU headroom below 16.7 ms.
3. Per-feature cost: switch one feature off and compare number 2.

- Drive frames with `renderer.setAnimationLoop()`. Pass nodes refresh when the renderer's own loop advances the frame id `[src src/renderers/common/Animation.js:85]`. Calling `render()` twice in one tick does not re-render the scene pass.
- A hidden window stops or slows animation callbacks **[ran]**. Keep it visible at the full 2560 × 1440.
- The figures here come from a toy scene at 1280 × 720, partly in a hidden pane. They say nothing about whether the tank will reach 60 fps.

## What was read and run

**Examples read** (script read in full): `webgpu_caustics`, `webgpu_materials_sss`, `webgpu_postprocessing_traa`, `webgpu_compute_water`, `webgpu_postprocessing_dof`, `webgpu_volume_caustics`, `webgpu_struct_drawindirect`.

**Read in part**: `webgpu_postprocessing_ao` (pipeline and scene, not the closing controls), `webgpu_reflection`, `webgpu_compute_birds`, `webgpu_postprocessing_ssgi`, `webgpu_upscaling_taau`, `webgpu_lights_projector` (caustic lines only), `webgpu_skinning_instancing` (a few lines).

**Not read**: the ocean, water, mirror, motion blur and volume-lighting examples.

**Checked by running**: refraction position, fluorescence values, spot irradiance, mirror position, velocity, shadow and mirror render counts, the `castShadowNode` trap, caustic focus and energy, indirect culling count. The full pipeline in section 7 ran without errors.

**Not checked**: how any of it looks, performance at 1440p with real assets, the self-shadow offset for thin tissue, polyp fading, TRAA quality on swaying polyps, `bendRay` in a scene.
