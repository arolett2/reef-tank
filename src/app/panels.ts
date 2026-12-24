// Connects the buttons and the behind-the-scenes tour to the running tank.
import { MathUtils } from 'three/webgpu';
import { buildBackstage } from '../backstage';
import type { World } from '../backstage/world';
import type { LeanIn } from '../controls';
import { LIGHTS, type LightId } from '../render/lights';
import { kit } from '../render/stage';
import { rebuildAll } from '../render/three-private';
import { roomIn } from '../tank';
import type { Tank } from './build-tank';
import type { Loop } from './loop';
import type { Options } from './options';
import { buildUI } from './ui';
import type { Post } from './views';

export type Tour = ReturnType<typeof buildBackstage>;

interface Running {
  tank: Tank;
  post: Post;
  lean: LeanIn;
  loop: Loop;
  options: Options;
  /** Builds the graphics programs, with this message on the screen. */
  prepare(message: string): Promise<void>;
  /** Keeps this many pixels at the right and bottom of the window free of the tank. */
  makeRoom: World['dock'];
}

/** z where the visitor's food lands: 20 cm behind the front pane. */
const FEED_Z = -0.2;

/** Drops food where the visitor stands, but not right at the side panes. */
function buildFeeding({ definition, fish }: Tank, lean: LeanIn) {
  const farthest = roomIn(definition.size).side(0.15);
  return () => fish?.feed(MathUtils.clamp(lean.eye.x, -farthest, farthest), FEED_Z);
}

/** Adds the buttons, unless a tool is taking a picture, and the tour, which it returns. */
export function buildPanels({ tank, post, lean, loop, options, prepare, makeRoom }: Running): Tour {
  const { definition, scene, camera, renderer, shell, reef, host, corals, fish, hardware } = tank;
  let light = options.light;
  /** The one way to change the light, for the buttons and for the tour. */
  const setLight = (wanted: LightId) => {
    light = wanted;
    loop.fadeTo(wanted);
    fish?.setNight(LIGHTS[wanted].night);
    ui?.markLight(wanted);
  };
  /** Builds every graphics program again, now with the tour's switches in it. */
  const rebuild = async () => {
    loop.pause(true);
    kit.in = true;
    rebuildAll(renderer);
    try {
      await prepare('');
    } finally {
      loop.pause(false);
    }
  };

  const ui = options.posed
    ? null
    : buildUI({ lean, start: light, setLight, feed: buildFeeding(tank, lean), backstage: () => tour.open() });
  const tour = buildBackstage({
    tank: definition,
    scene,
    camera,
    renderer,
    canvas: renderer.domElement,
    lean,
    post,
    shell: shell.parts,
    reef,
    host,
    corals,
    fish,
    hardware: hardware.object,
    light: () => light,
    setLight,
    toggleUI: (show) => ui?.show(show),
    openButton: ui?.backstageButton ?? null,
    rebuild,
    dock: makeRoom,
  });
  return tour;
}
