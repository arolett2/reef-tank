// Everything the tour adds to the scene and to the page, and how to put it all back.
import { tune } from '../render/stage';
import { el } from '../util/dom';
import { buildGlide } from './glide';
import { Orbit } from './orbit';
import { buildChains, buildEdges, buildFishMinds, buildLampLid, buildSeat } from './overlays';
import { buildCover, buildPanel, type PanelActions } from './panel';
import { buildPlaces } from './places';
import { buildPlayer } from './player';
import { css } from './style';
import { buildTags } from './tags';
import { buildTakeApart } from './take-apart';
import { buildWipe } from './wipe';
import type { World } from './world';

/** Drawings laid over the tank. */
function buildOverlays({ scene, tank, shell, reef, host, corals, fish }: World) {
  const colonies = [...corals, host].map(({ object }) => object);
  return {
    edges: buildEdges(() => [...reef.rocks, ...colonies]),
    chains: buildChains(host),
    seat: buildSeat(scene, tank),
    /** Null when the page was opened without fish. */
    minds: fish && buildFishMinds(scene, fish.mind),
    lid: buildLampLid(shell.lamp.bar, tank.lamp.bar),
  };
}

export function buildWorkshop(world: World, panelActions: PanelActions) {
  const { camera, canvas, tank, shell, post } = world;
  const orbit = new Orbit(camera, canvas, tank.size);
  const places = buildPlaces(world, orbit);
  const glide = buildGlide(buildTakeApart(world));
  const overlays = buildOverlays(world);

  const panel = buildPanel(panelActions);
  const wipe = buildWipe(canvas);
  const tags = buildTags(world);
  const cover = buildCover();
  const style = el('style');
  style.textContent = css;
  document.head.append(style);
  document.body.append(panel.root, wipe.line, tags.root, cover.root);

  const showMirrors = (yes: boolean) => {
    for (const pane of shell.panes) pane.visible = yes;
  };
  const player = buildPlayer(panel, glide.wanted, showMirrors);

  /** Undo everything a step or its controls may have changed. */
  const reset = () => {
    player.pause();
    glide.reset();
    Object.assign(tune, { speed: 1, swim: 1, light: false });
    post.show('final');
    showMirrors(true);
    overlays.edges.show(false);
    overlays.chains.show(false);
    overlays.seat.show(false);
    overlays.minds?.balls(false);
    overlays.minds?.goals(false);
    tags.clear();
    wipe.moveTo(0);
    wipe.line.hidden = true;
  };
  return { orbit, places, glide, overlays, panel, wipe, tags, cover, player, showMirrors, reset };
}
export type Workshop = ReturnType<typeof buildWorkshop>;
