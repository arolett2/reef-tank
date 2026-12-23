// The line of text in the middle of the page while there is no picture yet.
import { DefaultLoadingManager } from 'three/webgpu';

const element = document.getElementById('msg')!;

/** Counts the files as they arrive, until `showMessage` is called. */
export function countFiles() {
  DefaultLoadingManager.onProgress = (_url, done) => {
    element.textContent = `Filling the tank… ${done} pieces in`;
  };
}

/** Shows this text instead of the count; an empty one clears the line. */
export function showMessage(text: string) {
  DefaultLoadingManager.onProgress = () => {};
  element.textContent = text;
}
