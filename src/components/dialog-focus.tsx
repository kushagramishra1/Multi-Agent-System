"use client";
import { useEffect } from "react";

// Existing close buttons retain their own busy checks and workflow guards.
export function DialogFocus() {
  useEffect(() => {
    let current: HTMLElement | null = null;
    let previous: HTMLElement | null = null;
    const selector =
      'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]';
    const items = () =>
      Array.from(current?.querySelectorAll<HTMLElement>(selector) ?? []).filter(
        (el) => !!el.getClientRects().length,
      );
    const sync = () => {
      const dialog =
        Array.from(
          document.querySelectorAll<HTMLElement>('.modal-backdrop [role="dialog"],.desk-flyout'),
        ).at(-1) ?? null;
      if (current === dialog) return;
      if (!current) previous = document.activeElement as HTMLElement;
      current = dialog;
      if (dialog) {
        const controls = items();
        (controls.find((el) => el.matches("input,textarea")) ?? controls[0])?.focus({
          preventScroll: true,
        });
      } else if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
    function key(e: KeyboardEvent) {
      if (!current || e.defaultPrevented) return;
      if (e.key === "Escape" && current.matches(".crm-profile,.auth-modal")) {
        current.querySelector<HTMLButtonElement>(".modal-close:not(:disabled)")?.click();
      }
      if (e.key !== "Tab") return;
      const controls = items();
      if (!controls.length) return;
      const index = controls.indexOf(document.activeElement as HTMLElement);
      if (index < 0 || (e.shiftKey ? index === 0 : index === controls.length - 1)) {
        e.preventDefault();
        controls[e.shiftKey ? controls.length - 1 : 0].focus();
      }
    }
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
    document.addEventListener("keydown", key);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", key);
    };
  }, []);
  return null;
}
