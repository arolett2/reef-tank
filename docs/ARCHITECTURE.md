# How the reef tank is built

This page is for someone who wants to change the tank or learn from it. You do not need to know 3D graphics. The [explainer](explainer/) shows how the picture works; this page shows where things are and how to add more.

## The idea in five sentences

1. **A tank is data.** One file in `src/tanks/` says how big the glass is and what stands and swims in it.
2. **A species is one file.** Each fish and each coral has its own file, plus one line in a list.
3. **Everything in the water is a scene part.** All parts have the same small interface.
4. **`app/start.ts` only puts things together.** It holds no knowledge about any fish, coral or tank.
5. **Imports go one way.** A test checks this.

There is no plugin system, no event bus and no base class for things in the tank. The lists are plain objects, and TypeScript complains when an entry is incomplete.

## Words used here

| Word | Meaning |
|---|---|
| Mesh | A shape made of triangles |
| Shader | A small program that runs on the graphics card, for every corner or every pixel |
| Node | A piece of a shader, written in TypeScript with three.js's shading language, TSL |
| Uniform | A number the page can change while a shader runs, such as the time |
| Layer | A number on a mesh that says which cameras see it. In the tour, something it can take out of the picture |
| Full and light model | Two versions of one shape: detailed for close up, simple for afar and for mirrors |
| Solids | Balls that stand in for rock, coral and pumps, so fish can steer round them |
| Light | What the lamps are set to, such as the evening light, and whether it is night then |
| Colony | One coral standing in the tank |
| Host | The coral the clownfish live in |

## Where things are

These are the files to know. The small helpers beside them are left out.

```
src/
  main.ts              start here: shows a sketch of the tank, then fetches and runs app/start.ts
  tank.ts              the size of a tank, and helpers for "this far from the glass"
  life-flow.ts         what living things feel, as shader code: the moving water, its clock, the night
  controls.ts          the visitor's camera
  util/                loading files, repeatable random numbers, making parts of the page, and
                       gestures.ts: drag, zoom and click, for both cameras
  render/              light, water, glass, living tissue, and the steps that finish the picture
    pipeline.ts          the passes and steps from scene to finished picture
    lights.ts            the list of lights: day, evening, moonlight
    water.ts             waves, lamps and the ripple light
    reef-light.ts        what each colour channel of a lamp does, and the pigments of corals
    glass.ts             bends what is seen through the front pane
    living-material.ts   skin and flesh: glow, and light that gets through
    stage.ts             the switches with which the tour takes the picture apart
    layers.ts            who sees what: EVERYONE, VIEWER, MIRRORS
    tsl.ts               the one place that says shader nodes are untyped, and why
    three-private.ts     what leans on the insides of three.js, checked, and a list of where else
  scene/
    part.ts              what every part offers and is given: ScenePart, Frame, TankContext
    two-models.ts        switches between the full and the light model
    aquascape.ts         sets the rocks on the sand, and finds the surface for the corals
    plumb-line.ts        what lies straight below a point, answered quickly
    sand.ts              the sand bed; fit-sand.ts stretches it to the tank
    drifts.ts            sand and chips heaped against rock and coral
    footprint.ts         where rock and coral pass through the sand; sand-height.ts reads its height
    ground-materials.ts  what sand, chips and rock look like
    shell.ts             puts together what surrounds the reef, one file each:
      glass-box.ts         glass edges, water line, painted back pane
      mirrors.ts           the water surface and the side panes
      lamp.ts, room.ts     the lamp; the wall and the cabinet
      specks.ts            fine specks that drift in the water
      shell-piece.ts       what these pieces are made with
    water-veil.ts        the blue haze over everything in the water
    hardware.ts          pumps and other equipment: the list, and how it is hung
  coral/
    species/             one file per coral, and index.ts, the list
    stony.ts, soft.ts, torch.ts    the three ways to build a coral
    plant.ts             loads each species once and seats the colonies
    colony.ts            what stony and soft corals share: their files, and one colony in its seat
    drape.ts             lays a mat of polyps over uneven rock
    cups.ts, polyps.ts   small things on stony corals, drawn only near the eye
    near-view.ts         what the eye is close enough to see, for both
    tentacle.ts          the shape of one tentacle; tentacle-motion.ts moves the torch coral's
  fish/
    The simulation, without three.js:
    mind.ts              the whole tank: clock, events, places, and what each fish does next
    fish.ts              one fish: where it is, what it wants, what it remembers
    activity.ts          everything a fish can be doing, with the numbers each activity needs
    choose.ts            how a fish picks a place: the best of some random ones
    steering.ts          finds the way to its goal, round rock, glass and other fish
    moving.ts            turns and drives the body; fins.ts beats the fins that go with it
    field.ts             the solids as fish feel them
    food.ts, fright.ts, night.ts    eating, fleeing, going to bed
    lives/               three ways to spend a day: coral.ts, grazing.ts, school.ts
    species/             one file per fish, and index.ts, the list
    drawing/             turns the simulation's numbers into bent, coloured meshes
      load-fish.ts         the fish as a scene part
      pose-rows.ts         sends the pose of every fish to the graphics card
      swim.ts, skin.ts     the two halves of the shader: movement, then colour and shine
  tanks/
    definition.ts        what a tank definition holds
    home-reef.ts         the tank you see
    nano.ts              a small second tank: ?tank=nano
    index.ts             the list
  backstage/           the behind-the-scenes tour
    words.ts             its steps: text and controls
    actions.ts           what each control does
    step.ts              the kinds of controls, and their ids
    index.ts             opens it, goes from step to step, closes it
  app/
    start.ts             reads the options, builds the tank, runs it (about 50 lines)
    tank-sketch.ts       the drawing a visitor sees while the tank loads
    options.ts           what the address asks for
    build-tank.ts        builds every part from a tank's definition
    loop.ts              what happens in one frame
    prepare.ts           builds the graphics programs behind the loading screen
    panels.ts, ui.ts     buttons, and the link to the tour
    debug.ts             window.__reef, for the console and the tools
  dev/                 the fish test page (fish.html)
```

### Which way imports go

A file may import from its own folder and from lower rows. It may not import from a higher row, or from another folder in the same row.

| Row | Files |
|---|---|
| 7 | `main.ts` |
| 6 | `app/`, `dev/` |
| 5 | `backstage/` |
| 4 | `tanks/` |
| 3 | `coral/`, `fish/`, `controls.ts` |
| 2 | `scene/` |
| 1 | `render/`, `life-flow.ts` |
| 0 | `tank.ts`, `util/` |

One more rule: the fish simulation (`src/fish/*.ts` and `src/fish/lives/`) imports neither three.js nor `fish/drawing/`. From `fish/species/` it may only import types. So fish can be tested in seconds without a graphics card.

`tests/architecture.test.ts` reads the imports, `import type` included, and fails if a rule is broken.

## How it loads

1. `main.ts` is a few kilobytes and draws a sketch of the tank from its definition: glass, sand, lamps, and water that rises as files arrive. It looks through the opening camera, so a new tank gets a sketch that fits without any extra file. `main.ts` must not import three.js, or the sketch would have to wait for it.
2. Everything the opening view needs is asked for at once. `tools/pack.mjs` puts small stand-ins of the larger pictures into these models.
3. `later(...)` in `util/detail.ts` puts everything else off. The full pictures come first, then the close-up models and the tables of cups and polyps, those nearest to the eye before the others. Each is put in place in a frame of its own.

`npm run dev` skips the packing, so the first download is much larger there.

## The contracts

These are the few agreements that everything keeps. The code below is shortened; every field is explained in the file named.

### Places and sizes: `tank.ts`

Everything is in metres. The origin is the middle of the front pane, at the floor. x goes right, y up, and z towards you, so the water has negative z.

A part is given the `TankSize` it is built for and never knows it by heart. `roomIn(size)` turns a distance from the glass into a limit: `side(0.04)` is the largest x that stays 4 cm from a side pane, and `back` and `below` do the same for the back pane and the surface.

### A scene part: `scene/part.ts`

```ts
export interface ScenePart {
  object: THREE.Object3D;
  /** What fish must steer round. */
  solids?: readonly Ball[];
  /** What a visitor can lean in on. */
  spots?: readonly Spot[];
  /** Time has passed. */
  update?(frame: Frame): void;
  /** The eye may have moved: choose the full or the light model. Also called while time stands still. */
  seenFrom?(camera: THREE.PerspectiveCamera): void;
}
```

`Frame` holds the tank's time and `dt`, by how much life moves on; in a still, `dt` is 0. While it is built, a part gets a `TankContext`: the size, the renderer, the lights and the starting time.

There is no `dispose()`. One tank lives as long as its page, and another tank is chosen by loading the page again.

### A tank: `tanks/definition.ts`

```ts
export interface TankDefinition {
  size: TankSize;
  start: LightId; // the light to start with: 'day', 'evening' or 'moon'
  lamp: LampSetup;
  /** Which way the water drifts along the tank: 1 to the right, -1 to the left. */
  current: 1 | -1;
  /** Order matters: a later rock may lie on an earlier one. */
  rocks: RockPlace[];
  /** The coral the clownfish live in. Every tank needs one. */
  host: CoralPlace;
  corals: CoralPlace[];
  /** Order matters: it decides the random numbers each fish gets. */
  fish: FishGroup[];
  equipment: EquipmentPlace[];
  /** `wide` is the opening view; the others are for screenshots (?view=name). */
  views: { wide: View; [name: string]: View };
}
```

Each folder defines its own share, such as `RockPlace` in `scene/aquascape.ts`. The names of species and lights are checked: a wrong one does not compile. Heights are never given for rocks and corals. Each piece is lowered onto what is below it.

### A fish: `fish/species/species.ts`

A `FishSpecies` has a name, a model, and four shares:

| Share | What it says |
|---|---|
| `body` | How it moves: speeds, fins, bends, and the distance it keeps from things |
| `habits` | How it lives: where it belongs, how it eats, when and where it sleeps |
| `day` | A function: what it does when it is not fleeing, sleeping or eating |
| `look` | How it answers light: the wave of the body, the sheen of the scales, the colour of the flesh |

`habits.home` is `'coral'`, `'rock'` or `'school'`. It decides which water the fish may enter, where it flees and whether it dives into the host. The simulation asks for this word, never for the name of a species.

### A coral: `coral/species/species.ts`

A `CoralSpecies` has a name, the distance from which you look at it, and `load`. That function fetches the model once and returns a `CoralModel`, whose `plant` puts one colony in the tank and may be called many times. `stony(folder, skin)`, `soft(folder, look)` and the torch coral each make such a `load`.

A planted `Colony` is a scene part with a centre and a radius. One with tentacles also has a `host`: fish push its tentacles aside and can live in it.

### A light: `render/lights.ts`

A `Light` has a label, a `night` of 0 or 1, and a `setting`: how strong each colour of the lamp is, and how the eye gets used to it. The buttons, the tour, the address and the tools read the list. The lamps can fade from any light to any other, because a fade only moves the numbers of one setting to those of the next.

### A step that finishes the picture: `render/pipeline.ts`

A `PictureStep` takes the image and returns a changed one. If it names a `layer`, the tour can switch it off. The normal tank and the tour walk the same list. The passes before it (depth and motion, crevice shade, edge smoothing) feed each other and stay as plain code.

## What happens in one frame

`app/loop.ts` does this, in this order:

1. Read the clock. Slow motion and stills are made here; the parts only see the time and the step.
2. Move the camera, or let the tour move it.
3. Move the lamps, and the night, towards the light that was asked for, and set the water's clock. It keeps the time of the frame before as well: the shaders of soft corals, polyps and tentacles need both to say how far they moved, and in a still the two are equal.
4. Call `update(frame)` on every part, fish before corals: the fish push the host's tentacles aside in the same frame.
5. Call `seenFrom(camera)` on every part.
6. Draw the ripple light, then the picture.

The time, the current and the night are uniforms at the top of their files. That is on purpose: a page has one tank, and passing them through every shader would only add noise.

## Rules

- No species name outside its own file, its list, the tanks, the tour's words and tests.
- No bare tank size. Write a limit as a distance from the glass: `roomIn(size).side(0.04)`, not `0.56`.
- Render layers have names. The insides of three.js are reached through `render/three-private.ts`, which checks that they are still there. The few places that must replace a part themselves are listed at its top.
- A missing file is an error that names the file. There is one exception, and it writes to the console: close-up detail that does not arrive leaves the light model in place.
- The order of random draws is part of the behaviour. Do not add or move one without meaning to.

## How to add a fish

1. Copy the file in `src/fish/species/` that is nearest to your fish. You can build on another species and change only what differs:

   ```ts
   // src/fish/species/anthias.ts
   import { luminance, mix, vec3 } from 'three/tsl';
   import { hang } from '../lives/school';
   import { chromis } from './chromis';
   import type { FishSpecies } from './species';

   export const anthias: FishSpecies = {
     name: 'Lyretail anthias',
     model: 'chromis', // borrow a shape until you have your own
     close: 0.14,
     body: { ...chromis.body, cruise: 0.9 },
     habits: { ...chromis.habits, bedtime: [10, 30] },
     day: hang, // or roam, or stayHome, or a function of your own in this file
     look: {
       ...chromis.look,
       mark: [1, 0.5, 0.2],
       sheen: { facing: '#ff9a5c', tilted: '#ff5fa0', strength: 0.12, roughness: 0.3 },
       fleshTint: [1, 0.55, 0.35],
       // the picture in shades of orange, and the eyes as they are
       skin: ({ base, eye }) => mix(luminance(base).mul(vec3(2.2, 0.75, 0.3)), base, eye),
     },
   };
   ```

   The colour of a shiny fish comes from three places: `skin` is its own colour, `sheen` the gleam of its scales, and `fleshTint` the light that shines through it. Change all three.

2. Add it to the list in `src/fish/species/index.ts`. Its key there may be any text, such as `'royal-gramma'`.
3. Add `{ species: 'anthias', lengths: { count: 5, from: 0.06, to: 0.08 } }` to a tank.
4. Run `npm test`. One test lets the fish of every tank in the list live for ten minutes.

Your own model needs the vertex data described in [ASSETS.md](ASSETS.md). Until it exists, borrow the shape of another fish by naming that fish's model, as above.

### Something no other fish does

This lets the anthias turn on the spot now and then:

1. Add the activity to the list in `src/fish/activity.ts`, with the numbers that only it needs:

   ```ts
   // Anthias: species/anthias.ts.
   | { name: 'twirl'; side: Side }
   ```

2. TypeScript now asks for the words that the tour shows for it. Add `twirl: 'twirling',` to `DOING` in `src/backstage/words.ts`.
3. Put this at the end of `anthias.ts`, and write `day: hangAndTwirl` instead of `day: hang`:

   ```ts
   /** A day in the school, with a twirl on the spot now and then. */
   function hangAndTwirl(mind: Mind, fish: Fish) {
     if (fish.secondsLeft <= 0 && fish.random() < 0.2) {
       fish.place = [...fish.position];
       fish.begin({ name: 'twirl', side: fish.random() < 0.5 ? 1 : -1 }, fish.range(2, 4));
     }
     const twirl = fish.ongoing('twirl');
     if (twirl) fish.go(fish.place, 0.5, { face: fish.yaw + twirl.side });
     else hang(mind, fish);
   }
   ```

   It needs two more imports: `import type { Fish } from '../fish';` and `import type { Mind } from '../mind';`.

The simulation calls `day` 20 times a second, unless the fish is fleeing, sleeping or eating. These four do the work:

| Part of the fish | What it does |
|---|---|
| `begin(activity, seconds)` | Starts an activity that lasts this long |
| `secondsLeft` | Runs down by itself. At 0 it is time to choose what comes next |
| `ongoing(name)` | The current activity with its numbers, if it is this one and has time left; otherwise null |
| `go(place, speed, options)` | Says where to be, in metres, and how fast to get there, in body lengths per second. `face` is the way to look on arrival, in radians. Steering finds the way round rock and other fish |

Always use `fish.random()`, never `Math.random()`: then the same tank lives the same life every time, and a fault can be seen twice.

## How to add a coral

1. Put the model in `public/assets/<folder>/`; [ASSETS.md](ASSETS.md) lists the files. A new colour of an existing coral uses the existing folder, and nothing is loaded twice.
2. Add one file in `src/coral/species/`, as below.
3. Add it to the list in `src/coral/species/index.ts`, and a place for it in a tank.
4. Look at it from close up, in every light, with `npm run dev` running:

   ```bash
   node tools/sheet.mjs --views s9@30
   ```

   `s0` is the host, `s1` the first entry of `corals`, and so on; the fish come after the last coral. So `s9` is a coral added at the end of the home reef's list. `@30` is the angle of the lens in degrees: a smaller one shows less, but larger. For another tank, add its name: `--views s1@30 --tank nano`. The pictures are in `artifacts/`.

   If the coral floats, raise `sink`. If it stands at an odd angle, lower `lean`.
5. Save the reef for the fish tests, as in step 3 of [How to add a tank](#how-to-add-a-tank): fish steer round the new coral. `npm test` fails until you do.

### A stony coral

It has a skeleton and hardly moves. Its colour does not come from a picture: you give one for each kind of place on it.

```ts
// src/coral/species/green-lobo.ts
import { stony } from '../stony';
import type { CoralSpecies } from './species';

export const greenLobo: CoralSpecies = {
  name: 'Green lobo',
  close: 0.16,
  sandDrift: 0.007, // it stands on sand
  load: stony('mussa', {
    body: [0.05, 0.2, 0.06],
    edge: [0.1, 0.3, 0.1],
    valley: [0.2, 0.05, 0.05],
    tissue: [0.08, 0.4, 0.1],
    glowBody: ['green', 0.4],
  }),
};
```

Colours are linear red, green and blue from 0 to 1, not the values of a colour picker: a screen value of 50% is about 0.21 here. `new __reef.THREE.Color('#5a8f3c').toArray()` in the browser's console converts one.

| Field | What it does |
|---|---|
| `body`, `edge`, `valley` | Colour of the skin: in general, at growing tips and thin rims, and in pits and mouths |
| `tissue` | Colour of light that has passed through the flesh; usually `body`, but stronger |
| `glowBody`, `glowEdge`, `glowValley` | A pigment that shines in blue light, and how strongly: 0.1 is a hint, 1 is bright. The pigments are `cyan`, `green`, `gold`, `orange` and `red`, in `src/render/reef-light.ts` |
| `polyp` | Small polyps, drawn close up: their colour, glow and shape. They stand where the table `polyps` of the model says |
| `cups: true` | Plants modelled cups on the skin. Needs `cups.json` and `cups.bin`, which only `hyacinthus` and `secale` have |
| `pit` | From which depth on, 0 to 1, the valley colour starts and is complete |
| `crust` | What grows on its dead foot: `'algae'`, or `'rock'` to run into the rock below |
| `wine` | How far the darkest polyps go towards wine red, 0 to 1 |
| `detail`, `rough`, `scatter` | Strength of the fine pattern, roughness of the skin, and light that wanders between its parts |

### A soft coral

It has no skeleton: it sways and closes at night. Its colours are a function, because every species has its own pattern of mouth, disc and rim. This one is another colour of the zoanthids:

```ts
// src/coral/species/blue-zoanthid.ts
import { mix, vec3 } from 'three/tsl';
import { pigment } from '../../render/living-material';
import { soft } from '../soft';
import type { CoralSpecies } from './species';

export const blueZoanthid: CoralSpecies = {
  name: 'Blue zoanthids',
  close: 0.13,
  load: soft('zoanthid', {
    colours: (lights, { r }) => {
      const color = mix(vec3(0.3, 0.35, 0.1), vec3(0.02, 0.1, 0.35), r); // mouth, rim
      return { color, glow: pigment(lights, 'cyan').mul(r), tissue: color.mul(1.6) };
    },
    sway: 0.022,
    shutsAtNight: { least: 0.65, varies: 0.35 },
    drape: true,
  }),
};
```

| Field | What it does |
|---|---|
| `colours` | Gives the `color` of the skin, its `glow`, and the colour of light that has passed through it (`tissue`). It may use `r` (0 at the mouth, 1 at the rim), `who` (a random number for each polyp), `detail` (the fine pattern, around 0) and `own` (all four numbers of `color_1`, see [ASSETS.md](ASSETS.md)) |
| `sway` | How far the water carries its loosest parts, in metres for a current of 1 m/s |
| `shutsAtNight` | How far it closes, 0 to 1: every polyp by `least`, some by up to `varies` more |
| `drape: true` | Lays it over the rock like a mat. Leave it out for a coral that stands on a foot |

### Good to know

Six of the corals have feet made for the rock they stand on. If you move one, move its rock by the same amount, as `nano.ts` does, or check it from close up.

The torch coral always stands upright at its natural size, because the simulation of its tentacles does not know about a turn or a scale. Give it `turn: 0`, `scale: 1` and `lean: 0`; anything else is ignored with a warning in the console.

## How to add equipment

1. Put the model at `public/assets/hardware/<key>.glb`. [ASSETS.md](ASSETS.md) says how it must stand and what its vertex colours mean.
2. Add its key to `EQUIPMENT` in `src/scene/hardware.ts`. A pale grey heater, for example:

   ```ts
   heater: {
     colour: [0.2, 0.24, 0.25], // linear light, not screen colours; black if left out
     solids: [
       [0, 0.05, 0.03, 0.02],
       [0, -0.05, 0.03, 0.02],
     ],
   },
   ```

   `solids` are balls (x, y, z, radius, in metres) in the space of the model. Fish steer round them, and one that grazes may pick at them. Leave them out for something flat, such as the overflow comb.

3. Hang it in a tank: `{ model: 'heater', wall: 'back', along: -0.2, height: 0.3 }`. `along` is x on the back pane and z on a side pane.
4. If it has solids, save the reef again, as in step 3 of the next section. Then run `npm test`.

All equipment has the same slightly shiny surface. A part that turns must be a mesh of its own with "propeller" in its name, and its shaft must lie on the model's z axis.

## How to add a tank

1. Copy `src/tanks/nano.ts`, change it, and add it to the list in `src/tanks/index.ts`.
2. Open `http://localhost:5340/?tank=<name>`. `node tools/sheet.mjs --views wide,s0@30 --tank <name>` shows the whole tank and its host coral in every light, side by side. The other corals are `s1`, `s2` and so on, as in [How to add a coral](#how-to-add-a-coral).
3. Save the shape of its reef for the fish tests, with `npm run dev` running: `node tools/fish-track.mjs 10 --save --tank <name>`. Repeat this whenever you move a rock, a coral or a pump; a test reminds you.
4. Run `npm test`. It checks that every rock and coral is under water and inside the glass, that the host can hold fish, and that ten minutes of fish life stay in the water.

The current is `1` or `-1`: the way the water drifts along x. Tentacles and soft corals lean with it, and a school faces it. A single pump on a side pane pushes the water away from it, and a test checks that.

Only the torch coral can be the `host`, because only it has tentacles that make room for fish; with any other coral the tank stops with an error when it opens. More torch corals may stand under `corals`. Fish swim round those, and push their tentacles aside if they brush past.

Lights, glass, mirrors, sand, camera limits and fish all follow from `size`. These are the limits:

- The sand model is 1.2 by 0.5 m and is stretched to fit. Far from that size the dunes look squeezed, and you need a new model (`assets/sand/build.py`).
- The ripple light is computed for water up to about 0.6 m deep.
- Rocks come in five shapes and have no scale.
- The tour works in every tank, but its words describe the home reef. A step about a coral that is not there shows the whole tank instead.

## How to add a light

Add one entry to `LIGHTS` in `src/render/lights.ts`. This is a warm, low sun:

```ts
sunset: {
  label: 'Sunset',
  night: 0,
  setting: {
    violet: 0.02,
    royal: 0.1,
    blue: 0.12,
    cyan: 0.04,
    white: 0.3,
    warm: 0.4,
    level: 0.5,
    glow: 1.3,
    eyeR: 1.3,
    eyeG: 1.3,
    eyeB: 1.3,
  },
},
```

That is all. The page has a button for it, in the place it has in the list, and so has the tour. TypeScript names any field you forget. Look at it with `?light=sunset`, or beside the others with `node tools/sheet.mjs --views wide`. A tank starts with it if its definition says `start: 'sunset'`. Then run `npm test`, which fades from every light to every other.

| Field | What it does |
|---|---|
| `label` | The text on the button |
| `night` | 1 sends the fish to bed, closes the soft corals and opens the polyps of the stony ones; 0 is day |
| `violet`, `royal`, `blue`, `cyan`, `white`, `warm` | How strong each colour channel of the lamp is. Together they give the colour of the light. They also make corals glow: violet, royal and blue mostly the cyan pigments, the others mostly the green to red ones |
| `level` | Brightness of the whole lamp; 1 is full day |
| `glow` | How much the glow of corals stands out: 1 by day, about 3 in deep blue light |
| `eyeR`, `eyeG`, `eyeB` | How the eye gets used to the light: what the finished picture is multiplied by, in red, green and blue. Raise all three for a dim light, or the picture is dark. In blue light, lower blue against the others, or everything looks blue |

## How to add a picture step

Add one entry to `finishing` in `src/render/pipeline.ts`, where it belongs in the order. This one darkens the corners:

```ts
{
  layer: 'corners',
  apply: (image) => vec4(image.rgb.mul(screenUV.sub(0.5).length().mul(0.35).oneMinus()), 1),
},
```

`layer` is only needed for a switch in the tour. For that, add `corners: 1` to `LAYERS` in `src/render/stage.ts` (1 means: present in the finished picture), a control in `src/backstage/words.ts`, and a place in `src/backstage/build-up.ts`, where the last step of the tour builds the picture up: 0 in `TRIANGLES`, and 1 in one of the stops. Every step costs time on every pixel, so run `node tools/gate.mjs` afterwards.

## How to add a tour step

1. Add an entry to `STEPS` in `src/backstage/words.ts`: its text, where to sit (`'outside'`, `'front'` or a coral's key), which layers to show, and its controls.
2. A control of kind `layer` works at once. Any other control needs its id in `src/backstage/step.ts`, with the values it can have, and a function in `src/backstage/actions.ts`. TypeScript asks for the function if you forget it.
3. Run `npm test`. It checks that the source files a step names exist, that its coral is in the list, and that its address works. `#behind-the-scenes-<id>` opens the tour at that step.

## How to check a change

| Question | Command |
|---|---|
| Do types, format, fish, tanks and import rules hold? | `npm run check && npm test` |
| Do the fish still swim exactly as before? | `npx vitest run tests/fish-trace.test.ts` |
| Are the graphics programs the same as in another build? | `node tools/compare-programs.mjs` |
| Does everything stand in the same place? | `node tools/compare-scene.mjs` |
| Is it slower than before? | `node tools/compare-speed.mjs` |
| Is it still fast enough? | `node tools/gate.mjs` |

[tools/README.md](../tools/README.md) says what each tool needs. The address can ask for a tank, a light, a view or a still moment, such as `?tank=nano&light=evening&t=3`; the full list is at the top of `src/app/options.ts`.

The trace is swum in a tank of its own, `tests/frozen-world.json`, so you can rearrange and restock the real ones freely. If you change fish behaviour on purpose, record the trace again (the same command with `-u`) and say so in the commit. The trace is compared only on the kind of computer it was recorded on, because the last digits of sines differ between processors.

`window.__reef` in the console holds the running tank. The tools and the explainer's exercises depend on its members, which are listed and typed in `src/app/debug.ts`.
