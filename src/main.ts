// Start here. Draws a sketch of the tank to look at, then fetches the program and the tank itself. This file
// and what it imports are the first thing a visitor waits for, so three.js must not be among it.
import { showMessage } from './app/loading-message';
import { showSketch } from './app/tank-sketch';
import { tankNamed } from './tanks';

const address = new URLSearchParams(location.search);
// Any other option asks for a picture that the sketch would not look like.
if ([...address.keys()].every((option) => option === 'tank')) showSketch(tankNamed(address.get('tank')));

import('./app/start')
  .then(({ start }) => start())
  .catch((error: Error) => {
    console.error(error);
    showMessage(error.message);
  });
