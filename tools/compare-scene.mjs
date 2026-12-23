// Does everything in the tank still stand in the same place? Compares the scenes of two builds: every
// mesh, light and sprite with its place and shape. The fish are left out, and so is the angle of
// the propellers, which turn even in a still.
// Serve both builds first, as for compare-programs.mjs:
//   node tools/compare-scene.mjs [--old 5348] [--new 5346] [--query "t=3"]
// Ends with exit code 1 if anything differs.
import { launchBrowser, option, waitForTank } from './browser.mjs';

const query = option('query', 't=3');

/** In the page: one line of text for every mesh, light and sprite. */
function describeScene() {
  const { scene, fish } = window.__reef;
  const round = (value) => Math.round(value * 1e7) / 1e7 + 0; // "+ 0" turns -0 into 0
  const list = (values) => [...values].map(round).join(' ');

  /** A short number that stands for a long list of numbers (FNV-1a). */
  const hash = (values) => {
    let sum = 0x811c9dc5;
    for (const character of list(values)) {
      sum = Math.imul(sum ^ character.charCodeAt(0), 0x01000193) >>> 0;
    }
    return sum.toString(16);
  };

  const shape = ({ attributes }) =>
    ['position', 'normal', 'uv'].map((name) => attributes[name] && hash(attributes[name].array));

  /**
   * Where it is. A turn about its own z axis alone is left out: only propellers have one, and their
   * angle depends on the moment.
   */
  const place = (object) => {
    const { x, y } = object.rotation;
    if (x !== 0 || y !== 0) return list(object.matrixWorld.elements);
    const still = object.matrix
      .clone()
      .makeScale(...object.scale)
      .setPosition(object.position);
    if (object.parent) still.premultiply(object.parent.matrixWorld);
    return list(still.elements);
  };

  const lines = [];
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!object.isMesh && !object.isLight && !object.isSprite) return;
    for (let parent = object; parent; parent = parent.parent) {
      if (parent === (fish?.object ?? fish?.group)) return;
    }
    const facts = { type: object.type, layers: object.layers.mask, visible: object.visible };
    facts.shadows = [object.castShadow, object.receiveShadow];
    facts.place = place(object);
    if (!object.isLight) {
      facts.vertices = object.geometry.attributes.position.count;
      facts.shape = shape(object.geometry);
      facts.copies = object.count;
    }
    if (object.instanceMatrix) facts.instances = hash(object.instanceMatrix.array);
    if (object.isLight) {
      facts.colour = [object.color, object.groundColor].map((colour) => colour && list(colour.toArray()));
      facts.intensity = round(object.intensity);
    }
    if (object.shadow) {
      const { camera, mapSize, bias, normalBias, radius } = object.shadow;
      facts.shadowCamera = [camera.near, camera.far, camera.fov, camera.layers.mask].map(round);
      facts.shadow = [mapSize.x, mapSize.y, bias, normalBias, radius].map(round);
    }
    lines.push(JSON.stringify(facts));
  });
  return lines;
}

/** Loads one build and describes its scene. */
async function readScene(browser, port) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (error) => console.log(port, 'PAGE', error.message.slice(0, 300)));
  await page.goto(`http://127.0.0.1:${port}/?${query}`);
  await waitForTank(page, 3, 45000);
  const lines = await page.evaluate(describeScene);
  await page.close();
  return lines;
}

/** What is in `lines` but not in `others`, counting equal lines one by one. */
function leftOver(lines, others) {
  const rest = [...others];
  return lines.filter((line) => {
    const at = rest.indexOf(line);
    if (at < 0) return true;
    rest.splice(at, 1);
    return false;
  });
}

const browser = await launchBrowser();
try {
  const oldScene = await readScene(browser, option('old', 5348));
  const newScene = await readScene(browser, option('new', 5346));
  const onlyOld = leftOver(oldScene, newScene);
  const onlyNew = leftOver(newScene, oldScene);
  console.log(`old ${oldScene.length} new ${newScene.length} objects`);
  console.log(`only in old ${onlyOld.length}, only in new ${onlyNew.length}`);
  for (const line of onlyOld) console.log('- ', line);
  for (const line of onlyNew) console.log('+ ', line);
  process.exitCode = onlyOld.length + onlyNew.length ? 1 : 0;
} finally {
  await browser.close();
}
