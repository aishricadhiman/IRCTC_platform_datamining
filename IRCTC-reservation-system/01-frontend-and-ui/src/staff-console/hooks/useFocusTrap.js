import { useEffect, useEffectEvent } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Keeps Tab inside the panel while it is open, moves focus in on mount and
// returns it to whatever was focused before (the table row) on close.
export function useFocusTrap(ref, active, onClose) {
  // An effect event, not a dependency: callers pass inline handlers, and
  // re-running the effect on every keystroke in a reason box would move focus
  // onto the confirm button, where the next space would press it.
  const close = useEffectEvent(() => onClose?.());

  useEffect(() => {
    if (!active) return undefined;
    const previous = document.activeElement;
    const node = ref.current;
    const focusFirst = () => {
      if (!node) return;
      // A confirm button waiting on a reason is disabled and can't take focus,
      // so fall through to the first field rather than stay behind the modal.
      const target =
        node.querySelector('[data-autofocus]:not([disabled])') ?? node.querySelector(FOCUSABLE) ?? node;
      target.focus({ preventScroll: true });
    };
    const timer = setTimeout(focusFirst, 20);

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown);
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [ref, active]);
}
