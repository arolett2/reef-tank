// Small helpers to make parts of the page.

/** Make an HTML element with an optional class and text. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
};

/** Make a button that does not submit anything. */
export const button = (className: string, text: string, onClick: () => void) => {
  const element = el('button', className, text);
  element.type = 'button';
  element.onclick = onClick;
  return element;
};
