import { DestroyRef, inject } from '@angular/core';

export const TypingDelay = 300;

/** Runs `action` once `TypingDelay` after the last `call`; a pending run is dropped with the component. Call it in an injection context. */
export function debounced(action: () => void): { call(): void; flush(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = (): void => {
    clearTimeout(timer);
    timer = undefined;
  };
  inject(DestroyRef).onDestroy(cancel);
  return {
    call: () => {
      cancel();
      timer = setTimeout(() => {
        timer = undefined;
        action();
      }, TypingDelay);
    },
    flush: () => {
      if (timer === undefined) return;
      cancel();
      action();
    },
  };
}
