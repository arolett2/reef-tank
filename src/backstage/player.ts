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
    panel.board?.moveSlider('build', stop, BUILD[stop].name);
  };

  const play = () => {
    pause();
    let stop = 0;
    showStop(stop);
    timer = window.setInterval(() => {
      stop++;
      showStop(stop);
      if (stop === BUILD.length - 1) pause();
    }, PLAY_INTERVAL);
  };
  return { play, pause, showStop };
}
