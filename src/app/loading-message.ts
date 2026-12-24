// The line of text in the middle of the page while there is no picture, or none any more.
import { DefaultLoadingManager } from 'three/webgpu';

const element = document.getElementById('msg')!;
/** Set once nothing may replace the text any more. */
let isFinal = false;

/** Counts the files as they arrive, until `showMessage` is called. */
export function countFiles() {
  DefaultLoadingManager.onProgress = (_url, done) => {
    element.textContent = `Filling the tank… ${done} pieces in`;
  };
}

/** Shows this text instead of the count; an empty one clears the line. */
export function showMessage(text: string) {
  if (isFinal) return;
  DefaultLoadingManager.onProgress = () => {};
  element.textContent = text;
}

/** Shows this text for good, whatever is still going on. */
export function showLastMessage(text: string) {
  showMessage(text);
  isFinal = true;
}
