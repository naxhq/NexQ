/**
 * The unlisten functions of an effect's listeners. A listener's promise can settle after the effect was cleaned
 * up (a window that closed, or the label of a window that settled): its unlisten is then called at once, never lost.
 */
export function unlistenerBag() {
  let stopped = false;
  const fns: Array<() => void> = [];
  return {
    push(fn: () => void): void {
      if (stopped) fn();
      else fns.push(fn);
    },
    stop(): void {
      stopped = true;
      fns.splice(0).forEach((fn) => fn());
    },
  };
}
