import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { message } from "./api";
import { AppShell, Brand, type Screen } from "./AppShell";
import { Breakdown } from "./Breakdown";
import { CategorySettings } from "./CategorySettings";
import { localDate, periodBounds, periodRows, totals, type Expense, type Period } from "./domain";
import { ExpenseEditor, voiceDisabledNotice } from "./ExpenseEditor";
import { ExpenseHistory } from "./ExpenseHistory";
import { Icon } from "./Icon";
import { Overview, PeriodControls, periodName } from "./Overview";
import { ThemeToggle } from "./ThemeToggle";
import { useDiary } from "./useDiary";
import { useInstallPrompt } from "./useInstallPrompt";
import { consumeVoiceShortcut } from "./voiceShortcut";
import "./style.css";

type Diary = ReturnType<typeof useDiary>;
type OpenEditor = { expense: Expense | null; mode: "manual" | "voice" };

function Login({ diary }: { diary: Diary }) {
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const inputs = new FormData(e.currentTarget);
    try {
      await diary.login(
        String(inputs.get("email")),
        String(inputs.get("password")),
      );
    } catch (err) {
      setError(message(err));
    }
  }
  return (
    <main className="login">
      <div className="login-panel">
        <div className="heading">
          <Brand />
          <ThemeToggle />
        </div>
        <h1>Entrar</h1>
        <form onSubmit={submit}>
          <label>
            E-mail
            <input
              name="email"
              type="email"
              required
              autoComplete="username"
              autoCapitalize="none"
            />
          </label>
          <label>
            Senha
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          <button type="submit" className="primary" disabled={diary.busy}>
            Acessar meu diário
          </button>
        </form>
        {(error || diary.notice) && (
          <p role="status">{error || diary.notice}</p>
        )}
        {!diary.online && !diary.busy && (
          <button className="text" onClick={() => {
            setError("");
            void diary.refresh();
          }}>
            Verificar conexão
          </button>
        )}
      </div>
    </main>
  );
}

const screenHash = {
  home: "",
  history: "#historico",
  analytics: "#analises",
  settings: "#ajustes",
} as const;

const screenTitle = {
  home: "Meus gastos",
  history: "Histórico",
  analytics: "Análises",
  settings: "Ajustes",
} as const;

function currentScreen(): Screen {
  const screens = Object.keys(screenHash) as Screen[];
  return screens.find((screen) => screenHash[screen] === location.hash) ?? "home";
}

function ExpenseChoices({
  choose,
  close,
  available,
}: {
  choose: (mode: OpenEditor["mode"]) => void;
  close: () => void;
  available: boolean;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={modal}
      className="choice-sheet"
      aria-labelledby="choice-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="heading">
        <h2 id="choice-title">Novo gasto</h2>
        <button type="button" className="text icon-control" aria-label="Fechar" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <button type="button" className="choice-option" onClick={() => choose("manual")} disabled={!available} autoFocus>
        <span className="choice-icon"><Icon name="keyboard" /></span>
        <span>Preencher manualmente</span>
        <Icon name="chevronRight" />
      </button>
      <button type="button" className="choice-option" onClick={() => choose("voice")} disabled={!available}>
        <span className="choice-icon voice-choice"><Icon name="mic" /></span>
        <span>Registrar por voz</span>
        <Icon name="chevronRight" />
      </button>
    </dialog>
  );
}

function InstallInstructions({ close }: { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={modal}
      className="choice-sheet install-sheet"
      aria-labelledby="install-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="heading">
        <h2 id="install-dialog-title">Adicionar à tela inicial</h2>
      </div>
      <ol className="install-steps">
        <li>Toque em <strong>Compartilhar</strong> na barra do navegador.</li>
        <li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>
      </ol>
      <div className="install-sheet-actions">
        <button type="button" className="primary" onClick={close} autoFocus>
          Fechar
        </button>
      </div>
    </dialog>
  );
}

function Book({ diary }: { diary: Diary }) {
  const [screen, setScreen] = useState(currentScreen);
  const [period, setPeriod] = useState<Period>("month");
  const [date, setDate] = useState(localDate);
  const [homeCategory, setHomeCategory] = useState<string | null>(null);
  const [historyCategory, setHistoryCategory] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [installHelp, setInstallHelp] = useState(false);
  const [editor, setEditor] = useState<OpenEditor | null>(null);
  const [notice, setNotice] = useState<{ text: string; date?: string } | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const restoreTo = useRef<HTMLElement | null>(null);
  const moveFocus = useRef(false);
  const recentHeading = useRef<HTMLHeadingElement>(null);
  const installPrompt = useInstallPrompt();
  const { busy, data, online, voice } = diary;
  const voiceDisabled = voice === false;

  useEffect(() => {
    if (!busy && consumeVoiceShortcut())
      setEditor({ expense: null, mode: "voice" });
  }, [busy]);

  useEffect(() => {
    if (voiceDisabled && choosing) setChoosing(false);
  }, [voiceDisabled, choosing]);

  useEffect(() => {
    if (!installPrompt.canInstall && installHelp) setInstallHelp(false);
  }, [installPrompt.canInstall, installHelp]);

  useEffect(() => {
    function onHashChange() {
      const next = currentScreen();
      if (next === screen) return;
      moveFocus.current = true;
      setScreen(next);
    }
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, [screen]);

  useLayoutEffect(() => {
    if (moveFocus.current) {
      moveFocus.current = false;
      document.getElementById("diario")?.focus({ preventScroll: true });
      scrollTo(0, 0);
    }
  }, [screen]);

  useLayoutEffect(() => {
    if (choosing || editor || installHelp || !restoreTo.current) return;
    if (restoreTo.current.isConnected && !restoreTo.current.matches(":disabled"))
      restoreTo.current.focus({ preventScroll: true });
    else document.getElementById("diario")?.focus({ preventScroll: true });
    restoreTo.current = null;
  }, [choosing, editor, installHelp]);

  async function handleInstall() {
    const trigger = document.activeElement as HTMLElement | null;
    const outcome = await installPrompt.install();
    if (outcome === "ios") {
      restoreTo.current = trigger;
      setInstallHelp(true);
    }
  }

  function navigate(next: Screen) {
    if (next === screen) return;
    moveFocus.current = true;
    history.pushState(null, "", screenHash[next] || location.pathname + location.search);
    setScreen(next);
  }

  function openEditor(mode: OpenEditor["mode"], expense: Expense | null = null) {
    if (!choosing) restoreTo.current = document.activeElement as HTMLElement | null;
    setChoosing(false);
    setNotice(null);
    setEditor({ expense, mode });
  }

  function changePeriod(nextPeriod: Period, nextDate: string) {
    if (period === nextPeriod && date === nextDate) return;
    setPeriod(nextPeriod);
    setDate(nextDate);
    setHomeCategory(null);
    setHistoryCategory(null);
  }

  function openHistory(category: string | null) {
    setHistoryCategory(category);
    navigate("history");
  }

  function finishEditing(savedDate?: string, savedInstallments?: number) {
    if (savedDate) {
      const { start, end } = periodBounds(period, date);
      const text = editor?.expense
        ? savedInstallments && savedInstallments >= 2
          ? `Gasto parcelado em ${savedInstallments}x salvo`
          : "Alterações salvas"
        : savedInstallments && savedInstallments >= 2
          ? `Gasto parcelado em ${savedInstallments}x confirmado`
          : "Gasto confirmado";
      setNotice(savedDate < localDate(start) || savedDate > localDate(end)
        ? { text: `${text} para ${periodName("day", savedDate)}.`, date: savedDate }
        : { text: `${text}.` });
    }
    setEditor(null);
  }

  function openSavedExpense() {
    if (!notice?.date) return;
    changePeriod("day", notice.date);
    setHistoryRevision((revision) => revision + 1);
    setNotice({ text: notice.text });
    openHistory(null);
    if (screen === "history") {
      document.getElementById("diario")?.focus({ preventScroll: true });
      scrollTo(0, 0);
    }
  }

  const expenses = data?.expenses || [];
  const installmentCounts = new Map<string, number>();
  for (const row of expenses) {
    if (row.installmentGroup) {
      installmentCounts.set(
        row.installmentGroup,
        (installmentCounts.get(row.installmentGroup) ?? 0) + 1,
      );
    }
  }
  const rows = periodRows(expenses, period, date);
  const groups = totals(rows);
  const total = groups.reduce((sum, [, value]) => sum + value, 0);
  const ready = Boolean(data);
  const firstExpense = ready && expenses.length === 0;
  const controls = {
    period,
    date,
    onPeriod: (next: Period) => changePeriod(next, date),
    onDate: (next: string) => changePeriod(period, next),
  };
  const overview = (
    <Overview {...controls} expenses={expenses} rows={rows} total={total} ready={ready} busy={busy} />
  );
  function expenseHistory(recent = false) {
    const category = recent ? homeCategory : historyCategory;
    return (
      <ExpenseHistory
        key={recent ? undefined : historyRevision}
        rows={category ? rows.filter((row) => row.category === category) : rows}
        ready={ready}
        busy={busy}
        online={online}
        category={category}
        onClear={() => (recent ? setHomeCategory : setHistoryCategory)(null)}
        onEdit={(expense) => openEditor("manual", expense)}
        onDelete={diary.deleteExpense}
        onDeleteGroup={diary.deleteInstallmentGroup}
        installmentCounts={installmentCounts}
        periodLabel={periodName(period, date)}
        recent={recent}
        headingRef={recent ? recentHeading : undefined}
        onHistory={() => openHistory(homeCategory)}
      />
    );
  }

  return (
    <>
      <AppShell
        screen={screen}
        onNavigate={navigate}
        onNew={() => {
          if (voiceDisabled) {
            openEditor("manual");
          } else {
            restoreTo.current = document.activeElement as HTMLElement | null;
            setChoosing(true);
          }
        }}
        onInstall={installPrompt.canInstall ? () => void handleInstall() : undefined}
        online={online}
        busy={busy}
      >
        <div className="screen-content" key={screen}>
          <div className="page-heading"><h1>{screenTitle[screen]}</h1></div>
          {diary.notice && (
            <div className="notice">
              <div role="status">{diary.notice}</div>
              {diary.syncFailed && (
                <button type="button" className="text" disabled={busy} onClick={() => void diary.retrySync()}>
                  Tentar sincronizar
                </button>
              )}
            </div>
          )}
          <div className={notice ? "success-banner" : undefined}>
            <div role="status">
              {notice && <><Icon name="check" /><span>{notice.text}</span></>}
            </div>
            {notice?.date && (
              <button type="button" className="text" onClick={openSavedExpense}>
                Ver no Histórico
              </button>
            )}
          </div>
          {screen === "home" && (
            <>
              <div className="dashboard-grid home-dashboard">
                {overview}
                <section className="voice-card" aria-labelledby="voice-card-title">
                  <div className="voice-card-copy">
                    <h2 id="voice-card-title">
                      {firstExpense
                        ? "Registre seu primeiro gasto"
                        : voiceDisabled
                          ? "Registre um gasto"
                          : "Registre por voz"}
                    </h2>
                    <p>
                      {voiceDisabled
                        ? voiceDisabledNotice
                        : "Dite o gasto e revise o rascunho preparado pela IA."}
                    </p>
                    <div className="voice-card-actions">
                      {(firstExpense || voiceDisabled) && (
                        <button className="primary" type="button" disabled={!online || busy} onClick={() => openEditor("manual")}>
                          <Icon name="keyboard" /> Preencher manualmente
                        </button>
                      )}
                      {!voiceDisabled && (
                        <button className={firstExpense ? "secondary" : "primary"} type="button" disabled={!online || busy} onClick={() => openEditor("voice")}>
                          <Icon name="mic" /> Registrar por voz
                        </button>
                      )}
                    </div>
                  </div>
                  {!firstExpense && !voiceDisabled && (
                    <div className="voice-card-orb" aria-hidden="true">
                      <Icon name="mic" size={37} />
                    </div>
                  )}
                </section>
                <Breakdown
                  groups={groups}
                  total={total}
                  selected={homeCategory}
                  onSelect={(category) => setHomeCategory(homeCategory === category ? null : category)}
                  onViewFiltered={() => {
                    recentHeading.current?.focus({ preventScroll: true });
                    recentHeading.current?.scrollIntoView({ block: "start" });
                  }}
                  ready={ready}
                />
                {expenseHistory(true)}
              </div>
              <SyncStatus diary={diary} />
            </>
          )}
          {screen === "history" && (
            <>
              <div className="period-panel"><PeriodControls {...controls} /></div>
              {expenseHistory()}
              <SyncStatus diary={diary} />
            </>
          )}
          {screen === "analytics" && (
            <div className="dashboard-grid">
              {overview}
              <Breakdown groups={groups} total={total} onSelect={openHistory} ready={ready} />
            </div>
          )}
          {screen === "settings" && (
            <div className="settings-card">
              <CategorySettings diary={diary} />
              <section aria-labelledby="appearance-title">
                <div>
                  <h2 id="appearance-title">Aparência</h2>
                  <p>Escolha o tema deste aparelho.</p>
                </div>
                <ThemeToggle />
              </section>
              {installPrompt.canInstall && (
                <section className="settings-install" aria-labelledby="install-title">
                  <div>
                    <h2 id="install-title">Aplicativo</h2>
                    <p>Adicione à tela inicial para abrir em tela cheia e acessar mais rápido.</p>
                  </div>
                  <button className="secondary" type="button" onClick={() => void handleInstall()}>
                    <Icon name="download" /> Adicionar à tela inicial
                  </button>
                </section>
              )}
              <section aria-labelledby="session-title">
                <div>
                  <h2 id="session-title">Sessão</h2>
                  <p>Sair também remove a cópia offline deste aparelho.</p>
                </div>
                <button className="text sign-out" type="button" onClick={() => {
                  history.replaceState(null, "", location.pathname + location.search);
                  void diary.logout();
                }}>
                  <Icon name="logout" /> Sair
                </button>
              </section>
            </div>
          )}
        </div>
      </AppShell>
      {choosing && !voiceDisabled && <ExpenseChoices choose={openEditor} close={() => setChoosing(false)} available={online && !busy} />}
      {installHelp && <InstallInstructions close={() => setInstallHelp(false)} />}
      {editor && (
        <ExpenseEditor
          diary={diary}
          expense={editor.expense}
          mode={editor.mode}
          done={finishEditing}
          onManageCategories={() => {
            restoreTo.current = null;
            setEditor(null);
            navigate("settings");
          }}
        />
      )}
    </>
  );
}

function SyncStatus({ diary }: { diary: Diary }) {
  const update = diary.syncFailed ? diary.retrySync : diary.refresh;
  return (
    <footer className="sync-status">
      <span>{diary.data
        ? "Última sincronização · " + new Date(diary.data.syncedAt).toLocaleString("pt-BR")
        : "Histórico ainda não sincronizado"}</span>
      <button className="text" type="button" disabled={diary.busy} onClick={() => void update()}>
        <Icon name="refresh" size={16} /> Atualizar
      </button>
    </footer>
  );
}

function consumeInviteFromHash(): string | null {
  if (!location.hash.startsWith("#convite=")) return null;
  const raw = location.hash.slice("#convite=".length);
  history.replaceState(null, "", location.pathname + location.search);
  try {
    return decodeURIComponent(raw).trim() || null;
  } catch {
    return null;
  }
}

function InviteSignup({
  diary,
  token,
  onCancel,
}: {
  diary: Diary;
  token: string;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const inputs = new FormData(e.currentTarget);
    const email = String(inputs.get("email"));
    const password = String(inputs.get("password"));
    const confirmPassword = String(inputs.get("confirmPassword"));
    if (password !== confirmPassword) {
      setError("As senhas não conferem.");
      return;
    }
    try {
      await diary.redeemInvite(token, email, password);
    } catch (err) {
      setError(message(err));
    }
  }
  return (
    <main className="login">
      <div className="login-panel">
        <div className="heading">
          <Brand />
          <ThemeToggle />
        </div>
        <h1>Criar conta</h1>
        <p>Convite de uso único. Escolha seu e-mail e uma senha de pelo menos 12 caracteres.</p>
        <form onSubmit={submit}>
          <label>
            E-mail
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCapitalize="none"
            />
          </label>
          <label>
            Senha
            <input
              name="password"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirmar senha
            <input
              name="confirmPassword"
              type="password"
              required
              minLength={12}
              autoComplete="new-password"
            />
          </label>
          <button type="submit" className="primary" disabled={diary.busy}>
            Criar conta
          </button>
        </form>
        {(error || diary.notice) && (
          <p role="status">{error || diary.notice}</p>
        )}
        <button type="button" className="text" onClick={onCancel}>
          Já tenho conta
        </button>
      </div>
    </main>
  );
}

function App() {
  const diary = useDiary();
  const authenticated = Boolean(diary.marker && !diary.marker.pending);
  const [inviteToken, setInviteToken] = useState<string | null>(() => consumeInviteFromHash());

  useEffect(() => {
    if (authenticated && inviteToken) setInviteToken(null);
  }, [authenticated, inviteToken]);

  useEffect(() => {
    function onHashChange() {
      const next = consumeInviteFromHash();
      if (next) setInviteToken(authenticated ? null : next);
    }
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  }, [authenticated]);

  return authenticated ? (
    <Book key={diary.marker!.epoch} diary={diary} />
  ) : inviteToken ? (
    <InviteSignup
      diary={diary}
      token={inviteToken}
      onCancel={() => setInviteToken(null)}
    />
  ) : (
    <Login diary={diary} />
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js").catch(() => {
    /* Online access remains available. */
  });
