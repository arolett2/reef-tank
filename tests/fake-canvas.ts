/** As much of a canvas as the cameras use, for tests without a browser. */
export class FakeCanvas extends EventTarget {
  style = {};
  tabIndex = -1;
  clientWidth = 1280;
  clientHeight = 720;
  setPointerCapture() {}
  /** Sends a mouse event at this point of the canvas. */
  send(type: string, clientX: number, clientY: number, more = {}) {
    this.dispatchEvent(Object.assign(new Event(type), { pointerId: 1, clientX, clientY, ...more }));
  }
}
