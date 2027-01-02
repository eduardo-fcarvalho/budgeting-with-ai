import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { message } from "./api";
import { AppShell, Brand, type Screen } from "./AppShell";
import { Breakdown } from "./Breakdown";
import { CategoryIcon, resolveCategoryIcon } from "./categoryIcons";
import { CategorySettings } from "./CategorySettings";
import {
  cents,
  entryKind,
  filterHistoryExpenses,
  localDate,
  paymentMethods,
  periodBounds,
  periodRows,
  totals,
  type EntryKind,
  type Expense,
  type PaymentMethod,
  type Period,
} from "./domain";
import { EvolutionChart } from "./EvolutionChart";
import { ExpenseEditor } from "./ExpenseEditor";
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
            {diary.busy ? "Entrando…" : "Entrar no Ecoa"}
          </button>
        </form>
        {error && (
          <p className="auth-error" role="alert">{error}</p>
        )}
        {diary.notice && (
          <p role="status">{diary.notice}</p>
        )}
        {!diary.online && !diary.busy && (
          <button type="button" className="text" onClick={() => {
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
  settings: "#ajustes",
} as const;

const screenTitle = {
  home: "Meu diário",
  history: "Histórico",
  settings: "Ajustes",
} as const;

function currentScreen(): Screen {
  const screens = Object.keys(screenHash) as Screen[];
  return screens.find((screen) => screenHash[screen] === location.hash) ?? "home";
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
  const [homeKind, setHomeKind] = useState<EntryKind>("expense");
  const [historySearch, setHistorySearch] = useState("");
  const [historyKind, setHistoryKind] = useState<EntryKind | "all">("all");
  const [historyCategories, setHistoryCategories] = useState<string[]>([]);
  const [historyPayment, setHistoryPayment] = useState<PaymentMethod | "all">("all");
  const [historyInstallment, setHistoryInstallment] = useState<"all" | "single" | "installment">("all");
  const [historyMin, setHistoryMin] = useState("");
  const [historyMax, setHistoryMax] = useState("");
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [installHelp, setInstallHelp] = useState(false);
  const [editor, setEditor] = useState<OpenEditor | null>(null);
  const [notice, setNotice] = useState<{ text: string; date?: string } | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const restoreTo = useRef<HTMLElement | null>(null);
  const restoreSignOutFocus = useRef(false);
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

  useEffect(() => {
    if (screen !== "settings" && confirmSignOut) setConfirmSignOut(false);
  }, [screen, confirmSignOut]);

  useLayoutEffect(() => {
    if (moveFocus.current) {
      moveFocus.current = false;
      document.getElementById("diario")?.focus({ preventScroll: true });
      scrollTo(0, 0);
    }
  }, [screen]);

  useLayoutEffect(() => {
    if (editor || installHelp || !restoreTo.current) return;
    if (restoreTo.current.isConnected && !restoreTo.current.matches(":disabled"))
      restoreTo.current.focus({ preventScroll: true });
    else document.getElementById("diario")?.focus({ preventScroll: true });
    restoreTo.current = null;
  }, [editor, installHelp]);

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
    restoreTo.current = document.activeElement as HTMLElement | null;
    setNotice(null);
    setEditor({ expense, mode });
  }

  function clearHistoryFilters() {
    setHistorySearch("");
    setHistoryKind("all");
    setHistoryCategories([]);
    setHistoryPayment("all");
    setHistoryInstallment("all");
    setHistoryMin("");
    setHistoryMax("");
  }

  function toggleHistoryCategory(category: string) {
    setHistoryCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category],
    );
  }

  function changePeriod(nextPeriod: Period, nextDate: string) {
    if (period === nextPeriod && date === nextDate) return;
    setPeriod(nextPeriod);
    setDate(nextDate);
    setHomeCategory(null);
    clearHistoryFilters();
  }

  function openHistory(category: string | null, kind: EntryKind | "all" = "all") {
    setHistorySearch("");
    setHistoryKind(kind);
    setHistoryCategories(category ? [category] : []);
    setHistoryPayment("all");
    setHistoryInstallment("all");
    setHistoryMin("");
    setHistoryMax("");
    navigate("history");
  }

  function finishEditing(savedDate?: string, savedInstallments?: number, savedKind?: EntryKind) {
    if (savedDate) {
      const { start, end } = periodBounds(period, date);
      const text = editor?.expense
        ? savedInstallments && savedInstallments >= 2
          ? `Gasto parcelado em ${savedInstallments}x salvo`
          : "Alterações salvas"
        : savedKind === "income"
          ? "Entrada confirmada"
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
  const historyMinTrimmed = historyMin.trim();
  const historyMaxTrimmed = historyMax.trim();
  const minAmountCents = historyMinTrimmed ? cents(historyMinTrimmed) : null;
  const maxAmountCents = historyMaxTrimmed ? cents(historyMaxTrimmed) : null;
  const minAmountInvalid = Boolean(historyMinTrimmed && minAmountCents === null);
  const maxAmountInvalid = Boolean(historyMaxTrimmed && maxAmountCents === null);
  const rangeInverted =
    minAmountCents !== null && maxAmountCents !== null && minAmountCents > maxAmountCents;
  const rangeError =
    minAmountInvalid || maxAmountInvalid
      ? "Informe um valor válido em reais."
      : rangeInverted
        ? "O valor mínimo não pode ser maior que o máximo."
        : "";
  const activeHiddenFilters =
    (historyPayment !== "all" ? 1 : 0) +
    (historyInstallment !== "all" ? 1 : 0) +
    (minAmountCents !== null ? 1 : 0) +
    (maxAmountCents !== null ? 1 : 0);
  const hasHistoryFilters =
    Boolean(historySearch.trim()) ||
    historyKind !== "all" ||
    historyCategories.length > 0 ||
    activeHiddenFilters > 0 ||
    Boolean(historyMinTrimmed || historyMaxTrimmed);
  const filteredHistoryRows = filterHistoryExpenses(rows, {
    search: historySearch,
    kind: historyKind,
    categories: historyCategories,
    paymentMethod: historyPayment,
    installmentType: historyInstallment,
    minAmount: minAmountCents,
    maxAmount: maxAmountCents,
  });
  const categoryFrequency = new Map<string, { count: number; total: number }>();
  for (const row of rows) {
    const entry = categoryFrequency.get(row.category) ?? { count: 0, total: 0 };
    entry.count += 1;
    entry.total += row.amount;
    categoryFrequency.set(row.category, entry);
  }
  const allHistoryCategories = Array.from(
    new Set([
      ...categoryFrequency.keys(),
      ...(data?.categories ?? []),
      ...historyCategories,
    ]),
  ).sort((a, b) => {
    const fa = categoryFrequency.get(a);
    const fb = categoryFrequency.get(b);
    const countDiff = (fb?.count ?? 0) - (fa?.count ?? 0);
    if (countDiff !== 0) return countDiff;
    const totalDiff = (fb?.total ?? 0) - (fa?.total ?? 0);
    if (totalDiff !== 0) return totalDiff;
    return a.localeCompare(b, "pt-BR");
  });
  const topThreeCategories = allHistoryCategories.slice(0, 3);
  const selectedExtraCategories = historyCategories.filter(
    (category) => !topThreeCategories.includes(category),
  );
  const collapsedCategories = [...topThreeCategories, ...selectedExtraCategories];
  const visibleHistoryCategories = showAllCategories
    ? allHistoryCategories
    : collapsedCategories;
  const hiddenCategoryCount = Math.max(
    0,
    allHistoryCategories.length - collapsedCategories.length,
  );
  const breakdownRows = rows.filter((row) => entryKind(row) === homeKind);
  const groups = totals(breakdownRows);
  const breakdownTotal = groups.reduce((sum, [, value]) => sum + value, 0);
  const ready = Boolean(data);
  const controls = {
    period,
    date,
    onPeriod: (next: Period) => changePeriod(next, date),
    onDate: (next: string) => changePeriod(period, next),
  };
  const overview = (
    <Overview {...controls} expenses={expenses} rows={rows} ready={ready} busy={busy} />
  );
  function expenseHistory(recent = false) {
    return (
      <ExpenseHistory
        key={recent ? undefined : historyRevision}
        rows={
          recent
            ? homeCategory
              ? rows.filter((row) => row.category === homeCategory && entryKind(row) === homeKind)
              : rows
            : filteredHistoryRows
        }
        ready={ready}
        busy={busy}
        online={online}
        category={recent ? homeCategory : null}
        onClear={() => setHomeCategory(null)}
        hasFilters={recent ? Boolean(homeCategory) : hasHistoryFilters}
        onClearFilters={recent ? () => setHomeCategory(null) : clearHistoryFilters}
        onEdit={(expense) => openEditor("manual", expense)}
        onDelete={diary.deleteExpense}
        onDeleteGroup={diary.deleteInstallmentGroup}
        installmentCounts={installmentCounts}
        categoryIcons={data?.categoryIcons}
        periodLabel={periodName(period, date)}
        recent={recent}
        searchControlled={!recent}
        searchQuery={recent ? "" : historySearch}
        headingRef={recent ? recentHeading : undefined}
        onHistory={() => openHistory(homeCategory, homeCategory ? homeKind : "all")}
      />
    );
  }

  return (
    <>
      <AppShell
        screen={screen}
        onNavigate={navigate}
        onNew={() => openEditor(voiceDisabled ? "manual" : "voice")}
        onNewManual={() => openEditor("manual")}
        onInstall={installPrompt.canInstall ? () => void handleInstall() : undefined}
        online={online}
        busy={busy}
        voiceDisabled={voiceDisabled}
      >
        <div className="screen-content" key={screen}>
          {screen === "home" ? (
            <h1 className="sr-only">{screenTitle.home}</h1>
          ) : (
            <div className="page-heading"><h1>{screenTitle[screen]}</h1></div>
          )}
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
                <Breakdown
                  groups={groups}
                  total={breakdownTotal}
                  selected={homeCategory}
                  kind={homeKind}
                  onKindChange={(next) => {
                    setHomeKind(next);
                    setHomeCategory(null);
                  }}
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
              <section className="history-filters-panel" aria-label="Filtros do histórico">
                <div className="history-kind-toggle" role="group" aria-label="Tipo de lançamento">
                  {(
                    [
                      ["all", "Todos"],
                      ["expense", "Gastos"],
                      ["income", "Entradas"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={historyKind === value}
                      onClick={() => setHistoryKind(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="history-search">
                  <span>Buscar no histórico</span>
                  <input
                    type="search"
                    placeholder="Descrição, categoria ou pagamento"
                    value={historySearch}
                    disabled={!ready}
                    onChange={(event) => setHistorySearch(event.currentTarget.value)}
                  />
                </label>
                <div className="history-category-chips" role="group" aria-label="Filtrar por categoria">
                  <button
                    type="button"
                    className="filter-chip"
                    aria-pressed={historyCategories.length === 0}
                    onClick={() => setHistoryCategories([])}
                  >
                    Todas
                  </button>
                  {visibleHistoryCategories.map((category) => (
                    <button
                      key={category}
                      type="button"
                      className="filter-chip"
                      aria-pressed={historyCategories.includes(category)}
                      onClick={() => toggleHistoryCategory(category)}
                    >
                      <CategoryIcon
                        icon={resolveCategoryIcon(category, data?.categoryIcons)}
                        size={16}
                      />
                      <span>{category}</span>
                    </button>
                  ))}
                  {(hiddenCategoryCount > 0 || (showAllCategories && allHistoryCategories.length > 3)) && (
                    <button
                      type="button"
                      className="filter-chip filter-chip-more"
                      aria-expanded={showAllCategories}
                      onClick={() => setShowAllCategories((current) => !current)}
                    >
                      {showAllCategories ? "Ver menos" : `Ver mais (+${hiddenCategoryCount})`}
                    </button>
                  )}
                </div>
                <div className="history-filters-toolbar">
                  <button
                    type="button"
                    className="secondary filter-drawer-toggle"
                    aria-expanded={filtersOpen}
                    aria-controls={filtersOpen ? "history-advanced-filters" : undefined}
                    onClick={() => setFiltersOpen((current) => !current)}
                  >
                    <Icon name="filter" size={16} />
                    <span>Filtros</span>
                    {activeHiddenFilters > 0 && (
                      <>
                        <span className="filter-badge" aria-hidden="true">
                          {activeHiddenFilters}
                        </span>
                        <span className="sr-only">
                          {`${activeHiddenFilters} ${activeHiddenFilters === 1 ? "filtro ativo" : "filtros ativos"}`}
                        </span>
                      </>
                    )}
                  </button>
                  {hasHistoryFilters && (
                    <button
                      type="button"
                      className="text"
                      onClick={clearHistoryFilters}
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
                {filtersOpen && (
                  <div id="history-advanced-filters" className="history-advanced-filters">
                    <div className="history-filter-group">
                      <span className="history-filter-label">Forma de pagamento</span>
                      <div className="history-filter-options" role="group" aria-label="Forma de pagamento">
                        <button
                          type="button"
                          className="filter-chip"
                          aria-pressed={historyPayment === "all"}
                          onClick={() => setHistoryPayment("all")}
                        >
                          Todos
                        </button>
                        {paymentMethods.map(({ value, label }) => (
                          <button
                            key={value}
                            type="button"
                            className="filter-chip"
                            aria-pressed={historyPayment === value}
                            onClick={() => setHistoryPayment(value)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="history-filter-group">
                      <span className="history-filter-label">Parcelamento</span>
                      <div className="history-filter-options" role="group" aria-label="Parcelamento">
                        {(
                          [
                            ["all", "Todos"],
                            ["single", "À vista"],
                            ["installment", "Parcelado"],
                          ] as const
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            className="filter-chip"
                            aria-pressed={historyInstallment === value}
                            onClick={() => setHistoryInstallment(value)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="history-filter-range">
                      <label>
                        <span>Valor mínimo (R$)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          value={historyMin}
                          aria-invalid={minAmountInvalid || rangeInverted || undefined}
                          aria-describedby={rangeError ? "history-range-error" : undefined}
                          onChange={(event) => setHistoryMin(event.currentTarget.value)}
                        />
                      </label>
                      <label>
                        <span>Valor máximo (R$)</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0,00"
                          value={historyMax}
                          aria-invalid={maxAmountInvalid || rangeInverted || undefined}
                          aria-describedby={rangeError ? "history-range-error" : undefined}
                          onChange={(event) => setHistoryMax(event.currentTarget.value)}
                        />
                      </label>
                    </div>
                    {rangeError && (
                      <p id="history-range-error" className="history-filter-error" role="alert">
                        {rangeError}
                      </p>
                    )}
                  </div>
                )}
              </section>
              <EvolutionChart
                rows={filteredHistoryRows}
                period={period}
                selectedCategories={historyCategories}
                kindFilter={historyKind}
                onSelectCategory={toggleHistoryCategory}
              />
              {expenseHistory()}
              <SyncStatus diary={diary} />
            </>
          )}
          {screen === "settings" && (
            <div className="settings-card">
              <CategorySettings diary={diary} />
              <section aria-labelledby="appearance-title">
                <div>
                  <h2 id="appearance-title">Aparência</h2>
                  <p>Escolha o tema deste aparelho.</p>
                </div>
                <ThemeToggle allowSystemReset />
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
              <section className="settings-session" aria-labelledby="session-title">
                <div>
                  <h2 id="session-title">Sessão</h2>
                  <p>
                    {confirmSignOut
                      ? "Sair da conta e remover a cópia offline?"
                      : "Sair também remove a cópia offline deste aparelho."}
                  </p>
                </div>
                {confirmSignOut ? (
                  <div className="sign-out-confirm">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        setConfirmSignOut(false);
                        history.replaceState(null, "", location.pathname + location.search);
                        void diary.logout();
                      }}
                    >
                      Sim, sair
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      autoFocus
                      onClick={() => {
                        restoreSignOutFocus.current = true;
                        setConfirmSignOut(false);
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    ref={(button) => {
                      if (button && restoreSignOutFocus.current) {
                        restoreSignOutFocus.current = false;
                        button.focus();
                      }
                    }}
                    className="danger sign-out"
                    type="button"
                    onClick={() => setConfirmSignOut(true)}
                  >
                    <Icon name="logout" /> Sair
                  </button>
                )}
              </section>
              <details className="settings-about">
                <summary>
                  <span>Sobre o Ecoa</span>
                  <Icon name="chevronDown" size={18} className="settings-about-chevron" />
                </summary>
                <div className="settings-about-body">
                  <p>
                    Diário pessoal de gastos e entradas guiado por voz, com cópia offline no aparelho e foco em privacidade.
                  </p>
                  <dl className="settings-about-meta">
                    <div>
                      <dt>Versão</dt>
                      <dd>v0.1.0</dd>
                    </div>
                    <div>
                      <dt>Autor</dt>
                      <dd>Eduardo Carvalho</dd>
                    </div>
                  </dl>
                  <a
                    href="https://github.com/eduardo-fcarvalho/budgeting-with-ai"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="settings-about-link"
                  >
                    Código-fonte no GitHub
                  </a>
                </div>
              </details>
            </div>
          )}
        </div>
      </AppShell>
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
        {error && (
          <p className="auth-error" role="alert">{error}</p>
        )}
        {diary.notice && (
          <p role="status">{diary.notice}</p>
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
