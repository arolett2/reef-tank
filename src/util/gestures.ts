// What a mouse, a trackpad or fingers do on the canvas: drag, zoom, click. The visitor's camera and the
// tour's camera both listen here and only decide what each gesture means for them. Keys they hear themselves.

export interface Gestures {
  /** False while someone else holds the camera: then nothing here is called. */
  isListening(): boolean;
  /** One pointer is down and has moved by this many pixels since the last call. */
  drag(dx: number, dy: number): void;
  /** Wheel or pinch at this point: `factor` below 1 comes nearer, above 1 goes further away. */
  zoom(factor: number, x: number, y: number): void;
  /** Pressed and let go in one place. */
  click?(x: number, y: number): void;
  /** Moved without pressing. */
  hover?(x: number, y: number): void;
}

/** How strongly the wheel zooms, for each unit that it reports. */
const WHEEL_ZOOM = 0.0011;
/** The same for a pinch on a trackpad. It arrives as a wheel event too, in much smaller steps. */
const PINCH_ZOOM = 0.008;
/** Pixels a pointer may wander and still count as a click. */
const CLICK_SLOP = 5;

interface Point {
  x: number;
  y: number;
}
const placeOf = ({ clientX, clientY }: MouseEvent): Point => ({ x: clientX, y: clientY });

/**
 * Whether a key is pressed together with Ctrl, Alt or Command. Such a key belongs to the browser: it
 * enlarges the page, for example, or goes back to the last one.
 */
export const isShortcut = ({ ctrlKey, altKey, metaKey }: KeyboardEvent) => ctrlKey || altKey || metaKey;

export function trackGestures(element: HTMLElement, gestures: Gestures) {
  trackPointers(element, gestures);
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault(); // or the browser would zoom the page
      if (!gestures.isListening()) return;
      // The browser sets ctrlKey for a pinch, though no key is pressed.
      const strength = event.ctrlKey ? PINCH_ZOOM : WHEEL_ZOOM;
      gestures.zoom(Math.exp(event.deltaY * strength), event.clientX, event.clientY);
    },
    { passive: false },
  );
}

function trackPointers(element: HTMLElement, gestures: Gestures) {
  /** Every pointer that is down, and where it was last. */
  const pointers = new Map<number, Point>();
  /** Pixels moved since the first pointer came down. */
  let wandered = 0;
  /** Distance between two fingers at the last move, in pixels; 0 when not pinching. */
  let apart = 0;

  const pinch = () => {
    const [a, b] = [...pointers.values()];
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    if (apart) gestures.zoom(apart / distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
    apart = distance;
    wandered = CLICK_SLOP; // a pinch never ends in a click
  };

  element.addEventListener('pointerdown', (event) => {
    if (!gestures.isListening()) return;
    element.setPointerCapture(event.pointerId);
    if (!pointers.size) wandered = 0;
    pointers.set(event.pointerId, placeOf(event));
    apart = 0;
  });

  element.addEventListener('pointermove', (event) => {
    if (!gestures.isListening()) return;
    const now = placeOf(event);
    const last = pointers.get(event.pointerId);
    if (!last) {
      gestures.hover?.(now.x, now.y);
      return;
    }
    pointers.set(event.pointerId, now);
    if (pointers.size > 1) {
      pinch();
      return;
    }
    const dx = now.x - last.x;
    const dy = now.y - last.y;
    wandered += Math.abs(dx) + Math.abs(dy);
    if (wandered >= CLICK_SLOP) gestures.drag(dx, dy);
  });

  const release = (event: PointerEvent) => {
    const wasDown = pointers.delete(event.pointerId);
    apart = 0;
    const isClick = event.type === 'pointerup' && wasDown && !pointers.size && wandered < CLICK_SLOP;
    if (isClick) gestures.click?.(event.clientX, event.clientY);
  };
  element.addEventListener('pointerup', release);
  element.addEventListener('pointercancel', release);
}
