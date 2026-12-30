"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { IconButton } from "./ui";

const CHANGED = "vt-theme-change";

function subscribe(notify: () => void) {
  window.addEventListener(CHANGED, notify);
  return () => window.removeEventListener(CHANGED, notify);
}
const isLight = () => document.documentElement.dataset.theme === "light";

export default function ThemeToggle() {
  const light = useSyncExternalStore(subscribe, isLight, () => false);
  const toggle = () => {
    const next = light ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("vt_ui_theme", next); } catch {}
    window.dispatchEvent(new Event(CHANGED));
  };
  return (
    <IconButton label={light ? "Switch to dark theme" : "Switch to light theme"} onClick={toggle}>
      {light ? <Moon className="size-4" /> : <Sun className="size-4" />}
    </IconButton>
  );
}
