// What a visitor sees while there is no tank, or none any more: a line of text with a bar under it, over
// the sketch of the tank if there is one.
import { shareArrived } from '../util/fetch-file';
import { fadeSketch, fillSketch } from './tank-sketch';

const element = document.getElementById('msg')!;
/** Set once nothing may replace the text any more. */
let isFinal = false;
let countdown = 0;

/** Milliseconds between two looks at how much has arrived. */
const LOOK_EVERY = 100;

/** Shows the text with how much is done, from 0 to 1, as a number and as a bar. */
export function showProgress(text: string, share: number) {
  showMessage(`${text} ${Math.floor(share * 100)}%`);
  if (!isFinal) element.style.setProperty('--done', String(share));
}

/** Shows how much of the tank has arrived, until `showMessage` or `showProgress` is called. */
export function showDownloads() {
  let furthest = 0; // the share falls when more files are asked for; the bar does not
  const look = () => {
    furthest = Math.max(furthest, shareArrived());
    showProgress('Filling the tank…', furthest);
    fillSketch(furthest);
    countdown = window.setTimeout(look, LOOK_EVERY);
  };
  look();
}

/** Shows this text without a bar; an empty one clears the page for the tank. */
export function showMessage(text: string) {
  if (isFinal) return;
  clearTimeout(countdown);
  element.style.removeProperty('--done');
  element.textContent = text;
  if (!text) fadeSketch();
}

/** Shows this text for good, whatever is still going on. */
export function showLastMessage(text: string) {
  showMessage(text);
  isFinal = true;
}
