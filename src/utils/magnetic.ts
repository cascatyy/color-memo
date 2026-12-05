import { usePointerPosition } from './pointerPosition';

export function useMagnetic() {
  return usePointerPosition<HTMLButtonElement>((button, x, y) => {
    if (button.disabled) return;
    button.style.setProperty('--mag-x', `${(x * 2 - 1) * 5.2}px`);
    button.style.setProperty('--mag-y', `${(y * 2 - 1) * 4.4}px`);
  }, button => {
    button.style.removeProperty('--mag-x');
    button.style.removeProperty('--mag-y');
  });
}
