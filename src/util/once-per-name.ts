/**
 * Makes a loader that loads every name only once: whoever asks again gets the same promise, and so the
 * same shapes and pictures on the graphics card.
 */
export function oncePerName<Rest extends unknown[], Loaded>(
  load: (name: string, ...rest: Rest) => Promise<Loaded>,
) {
  const asked = new Map<string, Promise<Loaded>>();
  return (name: string, ...rest: Rest): Promise<Loaded> => {
    const loading = asked.get(name) ?? load(name, ...rest);
    asked.set(name, loading);
    return loading;
  };
}
