import { type ReactNode } from "react";
import { Icon } from "./Icon";
import "./shell.css";

const destinations = [
  { id: "home", label: "Início", icon: "home" },
  { id: "history", label: "Histórico", icon: "history" },
  { id: "settings", label: "Ajustes", icon: "settings" },
] as const;

export type Screen = (typeof destinations)[number]["id"];

export function Brand() {
  return (
    <div className="brand">
      <img src="/icon-192.png" alt="" width="36" height="36" />
      <span>Ecoa</span>
    </div>
  );
}

export function AppShell({
  screen,
  onNavigate,
  onNew,
  onInstall,
  online,
  busy,
  voiceDisabled = false,
  children,
}: {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
  onNew: () => void;
  onInstall?: () => void;
  online: boolean;
  busy: boolean;
  voiceDisabled?: boolean;
  children: ReactNode;
}) {
  const showStatus = busy || !online;

  return (
    <div className="app-shell">
      <a
        className="shell-skip"
        href="#diario"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("diario")?.focus();
        }}
      >
        Ir para o conteúdo
      </a>
      <header className="shell-header">
        <div className="shell-mobile-brand"><Brand /></div>
        {showStatus && (
          <span
            className="shell-status"
            role="status"
            data-state={busy ? "busy" : "offline"}
          >
            <Icon name={busy ? "refresh" : "offline"} size={16} />
            {busy ? "Atualizando…" : "Offline"}
          </span>
        )}
      </header>
      <nav className="shell-nav" aria-label="Navegação principal">
        <div className="shell-desktop-brand"><Brand /></div>
        <div className="shell-tabs">
          {destinations.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              className="shell-link"
              aria-current={screen === id ? "page" : undefined}
              onClick={() => onNavigate(id)}
            >
              <span className="shell-link-icon"><Icon name={icon} size={20} /></span>
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="shell-new shell-new-mobile"
          aria-label="Novo gasto"
          aria-haspopup="dialog"
          data-capture-mode={voiceDisabled ? "manual" : "voice"}
          disabled={!online || busy}
          onClick={onNew}
        >
          <Icon name={voiceDisabled ? "keyboard" : "mic"} size={24} />
        </button>
        <button
          type="button"
          className="shell-new shell-new-desktop"
          aria-label="Novo gasto"
          aria-haspopup="dialog"
          data-capture-mode={voiceDisabled ? "manual" : "voice"}
          disabled={!online || busy}
          onClick={onNew}
        >
          <span className="shell-new-icon">
            <Icon name={voiceDisabled ? "keyboard" : "mic"} size={20} />
          </span>
          <span>Novo gasto</span>
        </button>
        {onInstall && (
          <button
            type="button"
            className="shell-install-desktop"
            onClick={onInstall}
          >
            <span className="shell-link-icon"><Icon name="download" size={20} /></span>
            <span>Adicionar à tela inicial</span>
          </button>
        )}
      </nav>
      <main
        className="shell-content"
        id="diario"
        tabIndex={-1}
        aria-label={destinations.find(({ id }) => id === screen)?.label}
      >
        {children}
      </main>
    </div>
  );
}
