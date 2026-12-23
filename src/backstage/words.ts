// The words of the behind-the-scenes tour: its nine steps with their controls, and the stops of the last
// step's slider. What a control does is in index.ts, under the same id.
import type { Layer } from '../render/stage';

/** One control in the panel. `layer` is a switch for one layer of the picture. */
export type Control =
  | { kind: 'layer'; layer: Layer | 'mirrors'; label: string; note: string }
  | {
      kind: 'choice';
      id: string;
      label: string;
      options: [value: string, label: string, note?: string][];
      start: string;
    }
  | {
      kind: 'slider';
      id: string;
      label: string;
      ends: [string, string];
      min: number;
      max: number;
      start: number;
      steps?: number;
    }
  | { kind: 'switch'; id: string; label: string; note?: string; start: boolean }
  | { kind: 'button'; id: string; label: string };
export interface Step {
  id: string;
  /** Short name for the tab. */
  name: string;
  title: string;
  /** Paragraphs, as HTML. */
  text: string[];
  controls: Control[];
  /** What to try, as HTML. */
  look: string;
  /** Source files to read, each with what is in it. */
  code: [file: string, what: string][];
  /** `outside`, `front`, or the name of the coral to lean in on. */
  seat: string;
  /** Eye distance from the glass and angle of view, when the usual ones are too far off. */
  close?: [distance: number, fov: number];
  /** Layers that differ from the finished tank. */
  base: Partial<Record<Layer, number>>;
  /** Whether the surface and side panes mirror; yes if left out. */
  mirrors?: boolean;
  /** Where the before/after line starts; none if this step has no use for it. */
  wipe?: number;
}

/** Shapes and lamps only, without the finer effects of light. */
const BARE = { ripples: 0, glow: 0, flesh: 0, shade: 0, haze: 0 } as const;

export const STEPS: Step[] = [
  {
    id: 'set',
    name: 'The set',
    title: 'It is a film set',
    seat: 'outside',
    base: { bend: 0, haze: 0, lens: 0 },
    mirrors: false,
    text: [
      'You have stepped out of your chair. The tank is a stage: rock, sand, eight kinds of coral plus a torch coral, some pumps, and two lamps. Behind it, the room is one flat painted card.',
      'There is no water in it. Water is something the computer works out later, from how it bends, tints and mirrors light.',
    ],
    controls: [
      {
        kind: 'slider',
        id: 'apart',
        label: 'Take it apart',
        ends: ['Together', 'Apart'],
        min: 0,
        max: 1,
        start: 0,
      },
      {
        kind: 'switch',
        id: 'seat',
        label: 'Show your seat',
        note: 'Orange lines mark what you see from the front',
        start: true,
      },
      { kind: 'switch', id: 'labels', label: 'Labels', start: true },
    ],
    look: 'Drag to walk round the back. The back wall vanishes: flat cards are only drawn from their front side, because nobody was meant to stand there.',
    code: [
      ['src/scene/shell.ts', 'glass, lamps, room'],
      ['src/tanks/home-reef.ts', 'where every rock and coral stands'],
    ],
  },
  {
    id: 'shapes',
    name: 'Shapes',
    title: 'Everything solid is triangles',
    seat: 'Meat coral',
    close: [0.06, 9],
    base: { ...BARE, paint: 0, bump: 0, facets: 1 },
    wipe: 0.42,
    text: [
      'This is a patch of the red meat coral, about 3 cm across. A graphics chip draws one thing well: flat triangles, millions at a time. A 3D model, or <b>mesh</b>, is a list of corner points and which three make each triangle.',
      'Most of the stony corals began as 3D scans of real museum corals. This one had its flesh modelled on top, because a museum coral is bare skeleton. Each is kept twice: a detailed copy for close up and a simple one for far away, where you could not see the difference.',
    ],
    controls: [
      {
        kind: 'choice',
        id: 'surface',
        label: 'Show',
        options: [
          ['facets', 'Flat sides'],
          ['edges', 'Edges'],
          ['clay', 'Smooth'],
        ],
        start: 'facets',
      },
      {
        kind: 'choice',
        id: 'copy',
        label: 'Copy',
        options: [
          ['full', 'Detailed: 148,000 triangles'],
          ['light', 'Simple: 32,000 triangles'],
        ],
        start: 'full',
      },
    ],
    look: 'Switch from Flat sides to Smooth. No triangle moves. The computer only blends the light from corner to corner, and the edges disappear.',
    code: [
      ['src/util/glb.ts', 'loads both copies of a model'],
      ['src/coral/stony.ts', 'swaps them by distance'],
    ],
  },
  {
    id: 'paint',
    name: 'Paint',
    title: 'Colour comes from hidden numbers',
    seat: "Bird's nest coral",
    base: BARE,
    wipe: 0,
    text: [
      'Museum corals are bare white skeletons, so there is no colour to copy. Instead every corner of the mesh carries hidden numbers: how thick the flesh is, how close it is to a growing tip, how deep it sits in a dent.',
      'A small program, a <b>shader</b>, turns those numbers into colour for every pixel. Tips turn pale because their number says "tip".',
    ],
    controls: [
      {
        kind: 'layer',
        layer: 'hint',
        label: 'Hidden numbers',
        note: 'Red is thick flesh, green is tips, blue is dents',
      },
      { kind: 'layer', layer: 'paint', label: 'Colour', note: 'What the shader makes of them' },
      {
        kind: 'layer',
        layer: 'bump',
        label: 'Fine bumps',
        note: 'A picture that tilts the light; the shape stays the same',
      },
    ],
    look: 'Turn Colour off, then flip Fine bumps. The tiny pores are not in the mesh at all. They come from a picture called a <b>normal map</b>.',
    code: [
      ['src/coral/stony.ts', 'numbers in, colour out'],
      ['src/coral/soft.ts', 'the same for zoanthids and mushrooms'],
    ],
  },
  {
    id: 'light',
    name: 'Light',
    title: 'Two lamps and four tricks',
    seat: 'front',
    base: { ...BARE, shadow: 0 },
    wipe: 0.3,
    text: [
      'With only lamps, the tank looks like plastic toys under a bulb. Each switch below adds one thing real light does.',
      'The ripples are the hard one. The computer builds a water surface from 22 waves, bends the lamp light through it, and saves where the light piles up as a picture. Lamps then shine that picture onto everything.',
    ],
    controls: [
      {
        kind: 'layer',
        layer: 'shadow',
        label: 'Shadows',
        note: 'Each lamp first draws the tank from where it hangs',
      },
      { kind: 'layer', layer: 'ripples', label: 'Ripples', note: 'Light bent by the moving surface' },
      {
        kind: 'layer',
        layer: 'flesh',
        label: 'Light through flesh',
        note: 'Thin parts let light in from behind',
      },
      { kind: 'layer', layer: 'glow', label: 'Glow', note: 'Pigments turn blue light into green or orange' },
      {
        kind: 'switch',
        id: 'map',
        label: 'See the ripple picture',
        note: 'Two lamps across, three depths down',
        start: false,
      },
      {
        kind: 'choice',
        id: 'hour',
        label: 'Lamps',
        options: [
          ['day', 'Day'],
          ['evening', 'Evening blue'],
          ['moon', 'Moonlight'],
        ],
        start: 'day',
      },
    ],
    look: 'Choose Evening blue, wait a few seconds, then flip Glow. In blue light, the glow does most of the work.',
    code: [
      ['src/render/water.ts', 'waves, ripples and lamps'],
      ['src/render/living-material.ts', 'glow and light through flesh'],
    ],
  },
  {
    id: 'coral',
    name: 'Living coral',
    title: 'Coral is grown in layers',
    seat: 'Table Acropora',
    base: {},
    text: [
      "The scan is too coarse to hold a coral's tiny cups, so thousands of small cup models are planted on it, and little animals, the <b>polyps</b>, are planted in those.",
      'All polyps are one model drawn again and again with a different place, size and mood. That is called <b>instancing</b>, and it is why thousands cost so little. Only those near your eye are drawn.',
    ],
    controls: [
      { kind: 'slider', id: 'cups', label: 'Cups', ends: ['Bare scan', 'Grown'], min: 0, max: 1, start: 1 },
      { kind: 'slider', id: 'polyps', label: 'Polyps', ends: ['None', 'Grown'], min: 0, max: 1, start: 1 },
      {
        kind: 'choice',
        id: 'where',
        label: 'Look at',
        options: [
          ['Table Acropora', 'Cups'],
          ["Bird's nest coral", 'Polyps'],
          ['Torch coral', 'Torch coral'],
        ],
        start: 'Table Acropora',
      },
      {
        kind: 'slider',
        id: 'tentacles',
        label: 'Torch flesh',
        ends: ['Beads only', 'Full'],
        min: 0.12,
        max: 1,
        start: 1,
      },
    ],
    look: 'Go to the torch coral and slide its flesh away. Each of its 729 tentacles is a chain of 14 beads. Water pushes the beads, the chain pulls them back, 60 times a second.',
    code: [
      ['src/coral/cups.ts', 'plants the cups'],
      ['src/coral/polyps.ts', 'draws and moves the polyps'],
      ['src/coral/torch.ts', 'the bead chains'],
    ],
  },
  {
    id: 'fish',
    name: 'Fish',
    title: 'Fish have a mind and a body',
    seat: 'front',
    base: {},
    text: [
      'The mind chooses where to go and why. It cannot see the corals; it only knows a cloud of invisible balls that fill the same space, and steers round them.',
      'The body has no skeleton. One wave formula bends the whole mesh from nose to tail, and the fins get their own beat.',
    ],
    controls: [
      {
        kind: 'switch',
        id: 'balls',
        label: 'What fish can feel',
        note: 'Balls standing in for rock and coral',
        start: true,
      },
      {
        kind: 'switch',
        id: 'goals',
        label: 'Where they are going',
        note: 'A line to the point each one is heading for',
        start: true,
      },
      { kind: 'switch', id: 'moods', label: 'What they are doing', start: true },
      { kind: 'slider', id: 'swim', label: 'Body wave', ends: ['Stiff', 'Wild'], min: 0, max: 2.5, start: 1 },
      { kind: 'switch', id: 'slow', label: 'Slow motion', start: false },
      { kind: 'button', id: 'feed', label: 'Feed' },
      { kind: 'button', id: 'startle', label: 'Startle' },
    ],
    look: 'Slide Body wave to Stiff. The fish still go where they want, but they glide like toys on a string. Mind and body are separate programs.',
    code: [
      ['src/fish/fish.ts', 'choosing and steering'],
      ['src/fish/drawing/load-fish.ts', 'the wave that bends the mesh'],
    ],
  },
  {
    id: 'water',
    name: 'Water',
    title: 'Water is what it does to light',
    seat: 'front',
    base: {},
    text: [
      'Nothing here is a block of water. Four effects make you believe in it. Turn them off one at a time.',
      'Light bends where it meets the front glass, which makes the tank look shallower than it is. The surface and side panes act as mirrors. Each is drawn by its own extra camera, placed on the far side of the mirror.',
    ],
    controls: [
      { kind: 'layer', layer: 'bend', label: 'Bending', note: 'The tank looks about a quarter less deep' },
      { kind: 'layer', layer: 'haze', label: 'Blue haze', note: 'Water swallows red first' },
      { kind: 'layer', layer: 'mirrors', label: 'Mirrors', note: 'Surface and side panes' },
      { kind: 'slider', id: 'waves', label: 'Waves', ends: ['Still', 'Stormy'], min: 0, max: 3, start: 1 },
    ],
    look: 'Turn Bending off and on while watching the back corners. The whole tank gets deeper, then shallower. Then set Waves to Still: the ripples on the sand stop too, because one surface makes both.',
    code: [
      ['src/render/glass.ts', 'bending at the glass'],
      ['src/scene/shell.ts', 'haze and mirrors'],
      ['src/render/water.ts', 'the waves'],
    ],
  },
  {
    id: 'darkroom',
    name: 'Darkroom',
    title: 'The picture is developed',
    seat: 'Zoanthids',
    base: {},
    wipe: 0,
    text: [
      'The computer does not draw the tank once. It makes several working pictures first, then combines them into the one you see, 60 times a second.',
      'Look through the working pictures below. Then switch off the finishing steps one at a time to see what each adds.',
    ],
    controls: [
      {
        kind: 'choice',
        id: 'view',
        label: 'Working picture',
        options: [
          ['0', 'Final', 'Everything combined.'],
          ['1', 'Distance', 'Light is near, dark is far. The lens blur uses it.'],
          [
            '2',
            'Direction',
            'Each colour is a way a surface can face. Crevices are found from this and Distance.',
          ],
          ['3', 'Crevices', 'Dark where neighbours block the light.'],
          [
            '4',
            'Movement',
            'Bright is moving, dark is still. You are back at the front, where the fish are. It lets Steady edges find where each point was one frame ago.',
          ],
        ],
        start: '0',
      },
      {
        kind: 'layer',
        layer: 'shade',
        label: 'Crevice shade',
        note: 'Darkens corners that light struggles to reach',
      },
      {
        kind: 'layer',
        layer: 'smooth',
        label: 'Steady edges',
        note: 'Blends in earlier frames to hide jagged edges',
      },
      {
        kind: 'layer',
        layer: 'lens',
        label: 'Lens',
        note: 'Blur away from the focus, and a soft glow round bright spots',
      },
      {
        kind: 'layer',
        layer: 'grade',
        label: 'Film colour',
        note: 'Fits bright light onto a screen, as film does',
      },
    ],
    look: 'Turn off Steady edges and look closely at the outlines. They shimmer and turn jagged. That is the raw picture, before earlier frames are blended in.',
    code: [
      ['src/render/pipeline.ts', 'the whole darkroom, in order'],
      ['src/render/lens-blur.ts', 'the blur'],
    ],
  },
  {
    id: 'build',
    name: 'All together',
    title: 'Now build it yourself',
    seat: 'front',
    base: {},
    text: [
      'These are the main layers you have met, added one at a time. Drag slowly from left to right and name what changes.',
    ],
    controls: [
      {
        kind: 'slider',
        id: 'build',
        label: 'Build',
        ends: ['Triangles', 'Finished'],
        min: 0,
        max: 9,
        start: 0,
        steps: 9,
      },
      { kind: 'button', id: 'play', label: 'Play it' },
    ],
    look: 'Find the step where it stops looking like a model and starts looking like a place. People do not all pick the same one.',
    code: [
      ['src/main.ts', 'where all of this is put together'],
      ['src/render/stage.ts', 'the switches this tour uses'],
    ],
  },
];

/** Where the last step's slider starts: bare triangles. */
const TRIANGLES: Partial<Record<Layer, number>> = {
  paint: 0,
  bump: 0,
  shadow: 0,
  ripples: 0,
  glow: 0,
  flesh: 0,
  shade: 0,
  haze: 0,
  bend: 0,
  smooth: 1,
  lens: 0,
  grade: 0,
  facets: 1,
};
/** The last step's slider: what each stop adds, on top of the ones before. */
export const BUILD: { name: string; adds: Partial<Record<Layer, number>>; mirrors?: boolean }[] = [
  { name: 'Triangles', adds: {} },
  { name: 'Smooth surfaces', adds: { facets: 0 } },
  { name: 'Shadows', adds: { shadow: 1 } },
  { name: 'Colour', adds: { paint: 1 } },
  { name: 'Fine bumps', adds: { bump: 1 } },
  { name: 'Ripples', adds: { ripples: 1 } },
  { name: 'Glow and light through flesh', adds: { glow: 1, flesh: 1 } },
  { name: 'Crevice shade', adds: { shade: 1 } },
  { name: 'Water: bending, haze, mirrors', adds: { haze: 1, bend: 1 }, mirrors: true },
  { name: 'Lens and film colour: finished', adds: { lens: 1, grade: 1 } },
];
/** Everything the stops up to and including `stop` have added. */
export const buildAt = (stop: number) => {
  const added = BUILD.slice(0, stop + 1);
  const look: Partial<Record<Layer, number>> = Object.assign({}, TRIANGLES, ...added.map((b) => b.adds));
  return { look, mirrors: added.some((b) => b.mirrors) };
};

/** Plain words for what a fish's mind is doing, by the name of its state. */
export const DOING: Record<string, string> = {
  start: 'deciding',
  amble: 'wandering',
  dash: 'darting home',
  escape: 'fleeing',
  feed: 'feeding',
  greet: 'greeting',
  hold: 'holding its place',
  hover: 'hovering',
  nestle: 'nestling in',
  pass: 'passing through',
  pick: 'picking at a speck',
  refuge: 'hiding',
  sleep: 'sleeping',
  trip: 'on a trip',
  wiggle: 'wiggling',
  cruise: 'cruising',
  graze: 'grazing',
  pause: 'pausing',
};
