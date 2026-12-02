"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";

export function useHeaderDisclosure() {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      const menu = disclosure.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    }

    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, []);

  function closeMenu() {
    if (disclosure.current) disclosure.current.open = false;
    trigger.current?.focus();
  }

  function dismissWithKeyboard(event: KeyboardEvent<HTMLDetailsElement>) {
    if (event.key !== "Escape" || !disclosure.current?.open) return;
    event.preventDefault();
    closeMenu();
  }

  return { disclosure, trigger, dismissWithKeyboard };
}
