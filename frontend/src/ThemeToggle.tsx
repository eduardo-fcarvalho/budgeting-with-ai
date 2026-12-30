import { useEffect, useState } from "react";
import { Icon } from "./Icon";

type Theme = "light" | "dark";

const themeKey = "budgeting-theme";
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

function storedTheme(): Theme | null {
  try {
    const theme = localStorage.getItem(themeKey);
    return theme === "light" || theme === "dark" ? theme : null;
  } catch {
    return null;
  }
}

let chosenTheme = storedTheme();

function currentTheme(): Theme {
  return chosenTheme ?? (systemTheme.matches ? "dark" : "light");
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#000000" : "#f4f4f6");
  return theme;
}

applyTheme(currentTheme());

export function ThemeToggle({
  allowSystemReset = false,
}: {
  allowSystemReset?: boolean;
} = {}) {
  const [theme, setTheme] = useState(currentTheme);
  const [manual, setManual] = useState(() => chosenTheme !== null);
  const dark = theme === "dark";

  useEffect(() => {
    const update = () => {
      setManual(chosenTheme !== null);
      setTheme(applyTheme(currentTheme()));
    };
    update();
    systemTheme.addEventListener("change", update);
    return () => systemTheme.removeEventListener("change", update);
  }, []);

  function toggle() {
    chosenTheme = dark ? "light" : "dark";
    setManual(true);
    setTheme(applyTheme(chosenTheme));
    try {
      localStorage.setItem(themeKey, chosenTheme);
    } catch {
      // The theme remains active for this page if storage is unavailable.
    }
  }

  function resetToSystem() {
    chosenTheme = null;
    setManual(false);
    setTheme(applyTheme(currentTheme()));
    try {
      localStorage.removeItem(themeKey);
    } catch {
      // Ignore storage errors when returning to system preference.
    }
  }

  const toggleButton = (
    <button
      type="button"
      className="text theme-toggle"
      aria-label="Tema escuro"
      aria-pressed={dark}
      title={dark ? "Ativar tema claro" : "Ativar tema escuro"}
      onClick={toggle}
    >
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  );

  if (!allowSystemReset) return toggleButton;

  return (
    <div className="theme-controls">
      {manual && (
        <button type="button" className="text" onClick={resetToSystem}>
          Seguir sistema
        </button>
      )}
      {toggleButton}
    </div>
  );
}
