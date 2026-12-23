/** The look of everything the tour adds to the page. */
export const css = `
/* The panel: at the side, or along the bottom (.low) in a narrow window */
#back {
  position: fixed;
  inset: 0 0 0 auto;
  width: min(380px, 42vw);
  display: flex;
  flex-direction: column;
  background: #0b1019;
  color: #d5deea;
  font:
    15px/1.5 ui-sans-serif,
    system-ui,
    sans-serif;
  z-index: 3;
  border-left: 1px solid #1d2736;
}
#back[hidden],
#wipe[hidden] {
  display: none;
}
#back * {
  box-sizing: border-box;
}
#back.low {
  inset: auto 0 0 0;
  width: auto;
  height: 52vh;
  border-left: 0;
  border-top: 1px solid #1d2736;
}
#back button {
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  cursor: pointer;
  text-align: left;
}
#back :is(button, input, a):focus-visible,
#wipe:focus-visible {
  outline: 2px solid #ff8a52;
  outline-offset: 2px;
}
#back header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 12px 4px 20px;
}
#back header strong {
  font-weight: 600;
  color: #fff;
}
#back .shut {
  padding: 9px 12px;
  border-radius: 9px;
  color: #aebccd;
  white-space: nowrap;
}
#back .shut:hover {
  background: #18212f;
  color: #fff;
}
#back nav {
  display: flex;
  gap: 2px;
  overflow-x: auto;
  padding: 4px 14px 10px;
  scrollbar-width: none;
  flex: none;
  border-bottom: 1px solid #1d2736;
}
#back nav::-webkit-scrollbar {
  display: none;
}
#back nav button {
  flex: none;
  padding: 7px 9px;
  min-height: 40px;
  border-radius: 8px;
  font-size: 13px;
  color: #93a3b7;
}
#back nav button:hover {
  color: #fff;
}
#back nav [aria-current='step'] {
  background: #ff8a52;
  color: #1a0d05;
  font-weight: 600;
}
#back .body {
  flex: 1;
  overflow-y: auto;
  padding: 18px 20px 8px;
  scrollbar-width: thin;
  scrollbar-color: #2a374a transparent;
}
#back h2 {
  margin: 0 0 10px;
  font-size: 25px;
  line-height: 1.15;
  font-weight: 650;
  letter-spacing: -0.01em;
  color: #fff;
  text-wrap: balance;
}
#back h3 {
  margin: 20px 0 4px;
  font-size: 14px;
  font-weight: 600;
  color: #fff;
}
#back p {
  margin: 0 0 11px;
}
#back p b {
  color: #fff;
  font-weight: 600;
}
#back a {
  color: #ffab80;
}
/* The controls of a step */
#back .board {
  display: grid;
  gap: 4px;
  margin: 16px 0;
}
#back .sw {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 44px;
  padding: 7px 0;
  color: #fff;
}
#back small {
  display: block;
  font-size: 13px;
  line-height: 1.35;
  color: #93a3b7;
}
#back .sw i {
  flex: none;
  width: 40px;
  height: 24px;
  border-radius: 12px;
  background: #2a374a;
  position: relative;
  transition: background 0.2s;
}
#back .sw i::after {
  content: '';
  position: absolute;
  left: 3px;
  top: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #d5deea;
  transition: transform 0.2s;
}
#back .sw[aria-checked='true'] i {
  background: #ff8a52;
}
#back .sw[aria-checked='true'] i::after {
  transform: translateX(16px);
  background: #fff;
}
#back .choice,
#back .slider {
  padding: 7px 0;
}
#back label {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  color: #fff;
  margin-bottom: 6px;
}
#back label b {
  font-weight: 500;
  color: #ffab80;
  text-align: right;
}
#back .row {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
#back .row button,
#back .do {
  padding: 9px 13px;
  min-height: 40px;
  border-radius: 9px;
  background: #18212f;
  font-size: 14px;
}
#back .row button:not([aria-pressed='true']):hover,
#back .do:hover {
  background: #223047;
}
#back .row [aria-pressed='true'] {
  background: #ff8a52;
  color: #1a0d05;
  font-weight: 600;
}
#back .row + small {
  margin-top: 7px;
}
#back .row + small:empty {
  display: none;
}
#back .do {
  justify-self: start;
  color: #fff;
}
#back input[type='range'] {
  width: 100%;
  height: 28px;
  margin: 0;
  accent-color: #ff8a52;
  cursor: pointer;
}
#back .ends {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
  color: #93a3b7;
}
/* Below the controls */
#back .try {
  padding: 12px 14px;
  border-radius: 10px;
  background: #141d2a;
}
#back .code {
  list-style: none;
  margin: 0 0 14px;
  padding: 0;
  font-size: 13px;
  color: #93a3b7;
}
#back .code li {
  padding: 2px 0;
}
#back code {
  font:
    12.5px ui-monospace,
    Menlo,
    monospace;
  color: #c3d3e6;
}
#back .stats {
  margin: 0;
  padding: 8px 20px;
  font-size: 12.5px;
  line-height: 1.4;
  color: #7f90a5;
  border-top: 1px solid #1d2736;
  font-variant-numeric: tabular-nums;
  min-height: 52px;
}
#back footer {
  display: flex;
  gap: 8px;
  padding: 0 20px max(16px, env(safe-area-inset-bottom));
}
#back footer button {
  padding: 11px 16px;
  border-radius: 10px;
  background: #18212f;
  color: #fff;
}
#back footer button:disabled {
  opacity: 0.35;
  cursor: default;
}
#back footer .main {
  flex: 1;
  background: #ff8a52;
  color: #1a0d05;
  font-weight: 600;
  text-align: center;
}
#back.low .stats {
  display: none;
}
#back.low footer {
  padding-top: 8px;
}
#back.low .body {
  padding-top: 12px;
}
/* Covers the tank while its graphics programs are built again */
#cover {
  position: fixed;
  inset: 0;
  z-index: 4;
  display: grid;
  place-items: center;
  padding: 24px;
  text-align: center;
  background: #0b1019;
  color: #d5deea;
  font:
    17px ui-sans-serif,
    system-ui,
    sans-serif;
}
#cover[hidden] {
  display: none;
}
/* The before/after line */
#wipe {
  position: fixed;
  top: 0;
  bottom: 0;
  width: 44px;
  margin-left: -22px;
  cursor: ew-resize;
  touch-action: none;
  z-index: 2;
}
#wipe::before {
  content: '';
  position: absolute;
  left: 21px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: #fff;
  opacity: 0.85;
  box-shadow: 0 0 6px rgba(0, 0, 0, 0.6);
}
#wipe i {
  transform: translateX(var(--grip, 0));
  position: absolute;
  left: 6px;
  top: 50%;
  width: 32px;
  height: 32px;
  margin-top: -16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
}
#wipe i::after {
  content: '';
  position: absolute;
  inset: 10px 12px;
  border-left: 2px solid #1a2433;
  border-right: 2px solid #1a2433;
}
#wipe span {
  position: absolute;
  top: 16px;
  font:
    600 13px ui-sans-serif,
    system-ui,
    sans-serif;
  color: #fff;
  text-shadow:
    0 1px 4px #000,
    0 0 2px #000;
  white-space: nowrap;
}
#wipe .l {
  right: 34px;
}
#wipe .r {
  left: 34px;
}
#wipe.edge .l {
  display: none;
}
/* Name tags */
#tags span {
  position: fixed;
  left: 0;
  top: 0;
  padding: 3px 8px;
  border-radius: 7px;
  background: rgba(8, 12, 20, 0.78);
  color: #fff;
  font:
    13px/1.3 ui-sans-serif,
    system-ui,
    sans-serif;
  white-space: nowrap;
  pointer-events: none;
  z-index: 1;
  transition: opacity 0.2s;
}
#tags span:empty {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  #back * {
    transition: none !important;
  }
}
`;
