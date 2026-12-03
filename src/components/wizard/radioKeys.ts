import type { KeyboardEvent } from "react";

/**
 * Arrow-key navigation for a radiogroup (roving tabindex): Up/Left and Down/Right
 * move to the previous/next radio and select it, Home/End jump to the first/last.
 */
export function radioArrowKeys(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
  const current = radios.indexOf(document.activeElement as HTMLElement);
  if (current < 0) return;
  let next: number;
  switch (e.key) {
    case "ArrowDown":
    case "ArrowRight":
      next = (current + 1) % radios.length;
      break;
    case "ArrowUp":
    case "ArrowLeft":
      next = (current - 1 + radios.length) % radios.length;
      break;
    case "Home":
      next = 0;
      break;
    case "End":
      next = radios.length - 1;
      break;
    default:
      return;
  }
  e.preventDefault();
  radios[next].focus();
  radios[next].click();
}
