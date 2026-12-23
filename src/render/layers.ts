// Who sees what. Every camera and every mesh carries a set of layers, and a camera draws only what
// shares a layer with it.
//
// The visitor's camera sees EVERYONE and VIEWER; the cameras behind the mirrors see EVERYONE and
// MIRRORS. That is how a mirror shows a light model where the visitor sees the detailed one.

/** Seen by the visitor and by the mirrors. */
export const EVERYONE = 0;
/** Seen by the visitor only: detailed models, polyps, floating specks, and the mirrors themselves. */
export const VIEWER = 1;
/** Seen by the mirrors only. */
export const MIRRORS = 2;
