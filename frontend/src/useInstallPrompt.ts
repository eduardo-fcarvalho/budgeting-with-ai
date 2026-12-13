import { useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallMode = "prompt" | "ios" | null;
export type InstallOutcome = "accepted" | "dismissed" | "ios" | null;

let capturedPrompt: BeforeInstallPromptEvent | null = null;
let capturedInstalled = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function isStandalone() {
  return (
    Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches) ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIosDevice() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    capturedPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    capturedInstalled = true;
    capturedPrompt = null;
    notify();
  });
}

export function useInstallPrompt() {
  const [installed, setInstalled] = useState(() => capturedInstalled || isStandalone());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => (capturedInstalled ? null : capturedPrompt),
  );
  const isIos = isIosDevice();

  useEffect(() => {
    const sync = () => {
      const nextInstalled = capturedInstalled || isStandalone();
      setInstalled(nextInstalled);
      setDeferredPrompt(nextInstalled ? null : capturedPrompt);
    };
    listeners.add(sync);
    sync();
    const media = window.matchMedia?.("(display-mode: standalone)");
    const onChange = () => {
      if (isStandalone()) {
        capturedInstalled = true;
        capturedPrompt = null;
      }
      sync();
    };
    media?.addEventListener?.("change", onChange);
    return () => {
      listeners.delete(sync);
      media?.removeEventListener?.("change", onChange);
    };
  }, []);

  const mode: InstallMode = installed
    ? null
    : deferredPrompt
      ? "prompt"
      : isIos
        ? "ios"
        : null;
  const canInstall = mode !== null;

  async function install(): Promise<InstallOutcome> {
    if (installed) return null;
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === "accepted") capturedInstalled = true;
        return outcome;
      } finally {
        capturedPrompt = null;
        notify();
      }
    }
    if (isIos) return "ios";
    return null;
  }

  return { canInstall, mode, install };
}
