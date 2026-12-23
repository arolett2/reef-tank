// The last step: shows the tank at one stop of the slider, or plays through all of them.
import { LAYERS } from '../render/stage';
import { BUILD, buildAt } from './build-up';
import type { Wanted } from './glide';
import type { Panel } from './panel';

/** Milliseconds each stop stays when it plays by itself. */
const PLAY_INTERVAL = 1900;

export function buildPlayer(panel: Panel, wanted: Wanted, showMirrors: (yes: boolean) => void) {
  let timer = 0;
  const pause = () => clearInterval(timer);

  /** Show the tank with the first layers, up to this stop. */
  const showStop = (stop: number) => {
    const { look, mirrors } = buildAt(stop);
    Object.assign(wanted.layers, LAYERS, look);
    showMirrors(mirrors);
    panel.nameStop(BUILD[stop].name);
  };

  const play = () => {
    pause();
    let stop = 0;
    const show = () => {
      panel.moveSlider('build', stop);
      showStop(stop);
    };
    show();
    timer = window.setInterval(() => {
      stop++;
      show();
      if (stop === BUILD.length - 1) pause();
    }, PLAY_INTERVAL);
  };
  return { play, pause, showStop };
}
