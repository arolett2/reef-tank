// The words of the behind-the-scenes tour: its nine steps with their controls. What a control does is in
// actions.ts, under the same id.
import type { CoralId } from '../coral/species';
import type { ActivityName } from '../fish/activity';
import { BUILD } from './build-up';
import type { CloseUp, Step } from './step';

/** Near enough to see single polyps. */
const POLYPS_VISIBLE: CloseUp = { distance: 0.06, fov: 9 };

/** Corals that the choice `where` shows from nearer than usual. */
export const CLOSE_UPS: Partial<Record<CoralId, CloseUp>> = { seriatopora: POLYPS_VISIBLE };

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
      'You have stepped out of your chair. The tank is a stage: rock, sand, corals, pumps and lamps. Behind it, the room is one flat painted card.',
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
      ['src/scene/shell.ts', 'glass, mirrors, lamp, room'],
      ['src/tanks/home-reef.ts', 'where every rock and coral stands'],
      ['src/scene/drifts.ts', 'how sand gathers against the rock'],
    ],
  },
  {
    id: 'shapes',
    name: 'Shapes',
    title: 'Everything solid is triangles',
    seat: 'mussa',
    close: POLYPS_VISIBLE,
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
      ['src/scene/two-models.ts', 'swaps them by distance'],
    ],
  },
  {
    id: 'paint',
    name: 'Paint',
    title: 'Colour comes from hidden numbers',
    seat: 'seriatopora',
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
      ['src/coral/species/seriatopora.ts', 'the colours of this coral'],
      ['src/coral/soft.ts', 'the same for zoanthids and mushrooms'],
    ],
  },
  {
    id: 'light',
    name: 'Light',
    title: 'Lamps and four tricks',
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
        note: 'One column for each lamp, three depths down',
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
    seat: 'hyacinthus',
    base: {},
    text: [
      "The scan is too coarse to hold a coral's tiny cups, so thousands of small cup models are planted on it, and little animals, the <b>polyps</b>, are planted in those.",
      'All polyps are one model drawn again and again with a different place, size and mood. That is called <b>instancing</b>, and it is why thousands cost so little. Only those near your eye are drawn.',
    ],
    controls: [
      {
        kind: 'slider',
        id: 'cups',
        label: 'Cups',
        ends: ['Bare scan', 'Grown'],
        min: 0,
        max: 1,
        start: 1,
        coral: 'hyacinthus',
      },
      {
        kind: 'slider',
        id: 'polyps',
        label: 'Polyps',
        ends: ['None', 'Grown'],
        min: 0,
        max: 1,
        start: 1,
        coral: 'seriatopora',
      },
      {
        kind: 'choice',
        id: 'where',
        label: 'Look at',
        options: [
          ['hyacinthus', 'Cups'],
          ['seriatopora', 'Polyps'],
          ['torch', 'Torch coral'],
        ],
        start: 'hyacinthus',
      },
      {
        kind: 'slider',
        id: 'tentacles',
        label: 'Torch flesh',
        ends: ['Beads only', 'Full'],
        min: 0.12,
        max: 1,
        start: 1,
        coral: 'torch',
      },
    ],
    look: 'Go to the torch coral and slide its flesh away. Each of its 729 tentacles is a chain of 14 beads. Water pushes the beads, the chain pulls them back, 60 times a second.',
    code: [
      ['src/coral/cups.ts', 'plants the cups'],
      ['src/coral/polyps.ts', 'draws and moves the polyps'],
      ['src/coral/tentacle-motion.ts', 'moves the bead chains'],
      ['src/coral/torch.ts', 'the flesh around them'],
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
        note: 'Balls standing in for rock, coral and pumps',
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
      ['src/fish/mind.ts', 'what each fish does next'],
      ['src/fish/steering.ts', 'finding the way round the balls'],
      ['src/fish/drawing/swim.ts', 'the wave that bends the mesh'],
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
      ['src/scene/water-veil.ts', 'the blue haze'],
      ['src/scene/mirrors.ts', 'the mirrors'],
      ['src/render/water.ts', 'the waves'],
    ],
  },
  {
    id: 'darkroom',
    name: 'Darkroom',
    title: 'The picture is developed',
    seat: 'zoanthid',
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
          ['final', 'Final', 'Everything combined.'],
          ['distance', 'Distance', 'Light is near, dark is far. The lens blur uses it.'],
          [
            'direction',
            'Direction',
            'Each colour is a way a surface can face. Crevices are found from this and Distance.',
          ],
          ['crevices', 'Crevices', 'Dark where neighbours block the light.'],
          [
            'movement',
            'Movement',
            'Bright is moving, dark is still. You are back at the front, where the fish are. It lets Steady edges find where each point was one frame ago.',
          ],
        ],
        start: 'final',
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
        max: BUILD.length - 1,
        start: 0,
        steps: BUILD.length - 1,
      },
      { kind: 'button', id: 'play', label: 'Play it' },
    ],
    look: 'Find the step where it stops looking like a model and starts looking like a place. People do not all pick the same one.',
    code: [
      ['src/main.ts', 'where the tank starts'],
      ['src/app/build-tank.ts', 'puts everything in its place'],
      ['src/render/stage.ts', 'the switches this tour uses'],
    ],
  },
];

const ADDRESS = '#behind-the-scenes';

/** The end of an address that opens the tour at this step. */
export const addressOf = (step: Step) => `${ADDRESS}-${step.id}`;

/**
 * The number of the step that the end of an address asks for, or null when it does not ask for the tour.
 * An unknown step opens the first one.
 */
export function stepAtAddress(hash: string) {
  if (hash !== ADDRESS && !hash.startsWith(`${ADDRESS}-`)) return null;
  const index = STEPS.findIndex((step) => addressOf(step) === hash);
  return Math.max(index, 0);
}

/** Plain words for what a fish is doing. */
export const DOING: Record<ActivityName, string> = {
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
