// What each control of the tour does. The controls themselves are in words.ts, under the same ids.
import * as THREE from 'three/webgpu';
import { tune } from '../render/stage';
import type { Actions } from './step';
import { labelMoods, labelSet } from './tags';
import type { ControlHost } from './widgets';
import { CLOSE_UPS } from './words';
import type { Workshop } from './workshop';
import type { World } from './world';

/** The before/after line starts here when the visitor goes back to the detailed coral. */
const COPY_WIPE = 0.42;
/** How much further away to stand when the set is fully apart, so the pieces stay in view. Metres. */
const APART_EXTRA = 0.5;
/** Speed of the tank in slow motion. */
const SLOW = 0.2;

function buildActions(world: World, workshop: Workshop): Actions {
  const { tank, fish, post } = world;
  const { orbit, places, glide, overlays, wipe, tags, player } = workshop;
  const { wanted } = glide;
  const { edges, chains, seat, minds } = overlays;
  /** Where food falls and the fright comes from: in the middle, nearer the front than the back. */
  const inFront = -tank.size.depth * 0.4;

  return {
    apart(amount) {
      wanted.apart = amount;
      orbit.stepBack(APART_EXTRA * amount);
    },
    seat: seat.show,
    labels: (on) => (on ? labelSet(tags, world, seat.at) : tags.clear()),
    surface(look) {
      wanted.layers.facets = look === 'facets' ? 1 : 0;
      edges.show(look === 'edges');
    },
    copy(which) {
      const light = which === 'light';
      if (light !== tune.light) {
        // the simple copy is on both sides of the line, so there is nothing to compare
        wipe.line.hidden = light;
        wipe.moveTo(light ? 0 : COPY_WIPE);
      }
      tune.light = light;
    },
    map(on) {
      post.show(on ? 'ripples' : 'final');
      if (on) wipe.moveTo(0);
    },
    light: world.setLight,
    cups(amount) {
      wanted.layers.cups = amount;
    },
    polyps(amount) {
      wanted.layers.polyps = amount;
    },
    tentacles(amount) {
      wanted.layers.tentacles = amount;
      chains.show(amount < 0.95);
    },
    where: (coral) => places.lookAt(coral, CLOSE_UPS[coral]),
    balls: (on) => minds?.balls(on),
    goals: (on) => minds?.goals(on),
    moods: (on) => (on ? labelMoods(tags, fish) : tags.clear()),
    swim(amount) {
      tune.swim = amount;
    },
    slow(on) {
      tune.speed = on ? SLOW : 1;
    },
    feed: () => fish?.feed(0, inFront),
    startle: () => fish?.startle(new THREE.Vector3(0, tank.views.wide.eye[1], inFront)),
    waves(amount) {
      wanted.waves = amount;
    },
    view(picture) {
      post.show(picture);
      // movement needs the fish in view; the others are clearest close to a coral
      if (picture === 'movement') world.lean.home();
      else if (!world.lean.following) places.sitDown();
    },
    build(stop) {
      player.pause();
      player.showStop(stop);
    },
    play: player.play,
  };
}

/** Connects the controls on the panel with the tank. */
export function buildControlHost(world: World, workshop: Workshop): ControlHost {
  const actions = buildActions(world, workshop);
  const { glide, panel, showMirrors } = workshop;
  const { panes } = world.shell;
  return {
    // step.ts pairs each id with the values of its control, which TypeScript cannot follow through here
    run: (id, value) => (actions[id] as (value: unknown) => void)(value),
    showCoral: (coral) => panel.board?.choose('where', coral),
    layerIsOn(layer) {
      if (layer === 'mirrors') return panes.some((pane) => pane.visible);
      return glide.wanted.layers[layer] > 0.5;
    },
    setLayer(layer, on) {
      if (layer === 'mirrors') {
        showMirrors(on);
        return;
      }
      glide.wanted.layers[layer] = on ? 1 : 0;
      panel.board?.choose('view', 'final'); // a working picture would hide what the switch does
    },
    light: world.light,
  };
}
