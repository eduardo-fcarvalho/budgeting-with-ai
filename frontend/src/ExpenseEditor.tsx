import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { HttpError, message } from "./api";
import { CategoryIcon, resolveCategoryIcon } from "./categoryIcons";
import {
  cents,
  detectPaymentMethod,
  entryKind,
  localDate,
  money,
  paymentMethodLabel,
  paymentMethods,
  splitInstallments,
  type Draft,
  type EntryKind,
  type Expense,
  type PaymentMethod,
} from "./domain";
import { Icon } from "./Icon";
import type { useDiary } from "./useDiary";
import { VoiceRecorder } from "./VoiceRecorder";
import "./editor.css";

type Mode = "manual" | "voice";
export const voiceDisabledNotice =
  "O registro por voz está desativado neste ambiente. Preencha o lançamento manualmente.";
type EditorFields = {
  kind: EntryKind;
  description: string;
  price: string;
  date: string;
  category: string;
  paymentMethod: PaymentMethod | "";
  installments: string;
};

function kindLabel(value: EntryKind): string {
  return value === "income" ? "Entrada" : "Gasto";
}

const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short" });

function shortMonthYear(isoDate: string) {
  const [year, month] = isoDate.split("-");
  const label = monthFormat
    .format(new Date(Number(year), Number(month) - 1, 15))
    .replace(/\.$/, "")
    .toLocaleLowerCase("pt-BR");
  return `${label}/${year}`;
}

function parseInstallments(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const count = Number(trimmed);
  return Number.isInteger(count) && count >= 1 && count <= 48 ? count : null;
}

function installmentLabel(value: string) {
  const count = parseInstallments(value);
  if (count === null) return value.trim();
  return count >= 2 ? `${count}x` : "À vista";
}

function installmentPreviewText(totalCents: number, count: number, firstDate: string) {
  const parts = splitInstallments(totalCents, count, firstDate);
  if (parts.length < 2) return "";
  const range = `${shortMonthYear(parts[0].date)} a ${shortMonthYear(parts[parts.length - 1].date)}`;
  const remainder = totalCents % count;
  if (remainder === 0) {
    return `${count} parcelas de ${money(parts[0].amount)} · ${range}`;
  }
  const restCount = count - remainder;
  const firstLabel = remainder === 1 ? "1ª" : String(remainder);
  return `${firstLabel} de ${money(parts[0].amount)} e ${restCount} de ${money(parts[remainder].amount)} · ${range}`;
}

function inputPrice(amount: number | null | undefined) {
  return amount ? (amount / 100).toFixed(2).replace(".", ",") : "";
}

function displayPrice(price: string) {
  const amount = cents(price);
  return amount === null ? price.trim() : money(amount);
}

function matchCategory(raw: string | null | undefined, categories: string[]) {
  const trimmed = raw?.trim();
  if (!trimmed) return "";
  const exact = categories.find((name) => name === trimmed);
  if (exact) return exact;
  const lower = trimmed.toLocaleLowerCase("pt-BR");
  return categories.find((name) => name.toLocaleLowerCase("pt-BR") === lower) ?? "";
}

function resolveDraftKind(draft: Draft): EntryKind {
  return draft.kind === "income" ? "income" : "expense";
}

function resolveDraftPaymentMethod(draft: Draft, kind: EntryKind): PaymentMethod | "" {
  if (draft.paymentMethod && paymentMethods.some((entry) => entry.value === draft.paymentMethod)) {
    return draft.paymentMethod;
  }
  if (
    kind === "expense" &&
    draft.installments != null &&
    Number.isInteger(draft.installments) &&
    draft.installments >= 2
  ) {
    return "credit";
  }
  return detectPaymentMethod(draft.description || "") ?? "";
}

function draftBannerHint(
  missingPrice: boolean,
  missingPayment: boolean,
  missingCategory: boolean,
) {
  const parts: string[] = [];
  if (missingPrice) parts.push("informe o valor");
  if (missingPayment) parts.push("selecione a forma de pagamento");
  if (missingCategory) parts.push("selecione uma categoria pessoal");
  if (parts.length === 0) return "Confira e ajuste os campos antes de confirmar.";
  const joined =
    parts.length === 1
      ? parts[0]
      : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
  return `${joined[0].toUpperCase()}${joined.slice(1)} e confira os demais campos.`;
}

export function ExpenseEditor({
  diary,
  expense,
  mode,
  done,
  onManageCategories,
}: {
  diary: ReturnType<typeof useDiary>;
  expense: Expense | null;
  mode: Mode;
  done: (savedDate?: string, savedInstallments?: number, savedKind?: EntryKind) => void;
  onManageCategories?: () => void;
}) {
  const voiceDisabled = diary.voice === false;
  const paymentMethodLocked = Boolean(expense?.installmentGroup);
  const initialKind: EntryKind = paymentMethodLocked ? "expense" : entryKind(expense ?? {});
  const [id] = useState(() => expense?.id || crypto.randomUUID());
  const [view, setView] = useState<Mode>(() => (mode === "voice" && voiceDisabled ? "manual" : mode));
  const [fromVoice] = useState(() => mode === "voice");
  const [kind, setKind] = useState<EntryKind>(initialKind);
  const [initialDate] = useState(() => expense?.date || localDate());
  const [description, setDescription] = useState(expense?.description || "");
  const [price, setPrice] = useState(inputPrice(expense?.amount));
  const [date, setDate] = useState(initialDate);
  const [category, setCategory] = useState(expense?.category || "");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">(() =>
    expense?.installmentGroup ? "credit" : (expense?.paymentMethod ?? ""),
  );
  const [paymentMethodManual, setPaymentMethodManual] = useState(() =>
    Boolean(expense?.paymentMethod || expense?.installmentGroup),
  );
  const [paymentMethodAuto, setPaymentMethodAuto] = useState(false);
  const [installments, setInstallments] = useState("1");
  const [appliedDraft, setAppliedDraft] = useState<EditorFields | null>(null);
  const [draftToReview, setDraftToReview] = useState<EditorFields | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryCreateError, setCategoryCreateError] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  const confirmation = useRef<HTMLDialogElement>(null);
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const saveButton = useRef<HTMLButtonElement>(null);
  const saveError = useRef<HTMLParagraphElement>(null);
  const isIncome = kind === "income";
  const amount = cents(price);
  const installmentCount = parseInstallments(installments);
  const showInstallmentsField = kind === "expense" && paymentMethod === "credit" && !paymentMethodLocked;
  const cleanCategory = category.trim();
  const original = appliedDraft ?? {
    kind: initialKind,
    description: expense?.description ?? "",
    price: inputPrice(expense?.amount),
    date: initialDate,
    category: expense?.category ?? "",
    paymentMethod: expense?.installmentGroup ? "credit" : (expense?.paymentMethod ?? ""),
    installments: "1",
  };
  const changed =
    kind !== original.kind ||
    description.trim() !== original.description.trim() ||
    (amount === null ? price.trim() !== original.price : amount !== cents(original.price)) ||
    date !== original.date ||
    cleanCategory !== original.category.trim() ||
    paymentMethod !== original.paymentMethod ||
    ((!expense || !expense.installmentGroup) &&
      kind === "expense" &&
      paymentMethod === "credit" &&
      installments.trim() !== original.installments.trim());
  const draftReady = appliedDraft !== null;
  const activeView: Mode = voiceDisabled && view === "voice" ? "manual" : view;
  const showVoiceUnavailable = voiceDisabled && fromVoice && !draftReady;
  const decision = confirmClose ? "close" : draftToReview ? "replace" : null;
  const proposedInstallmentCount = draftToReview ? parseInstallments(draftToReview.installments) : null;
  const showInstallmentsComparison = Boolean(
    !paymentMethodLocked &&
      draftToReview &&
      ((kind === "expense" && paymentMethod === "credit" && installmentCount !== null && installmentCount >= 2) ||
        (draftToReview.kind === "expense" &&
          draftToReview.paymentMethod === "credit" &&
          proposedInstallmentCount !== null &&
          proposedInstallmentCount >= 2)),
  );
  const comparison = draftToReview && [
    ["Tipo", kindLabel(kind), kindLabel(draftToReview.kind)],
    ["Valor", displayPrice(price), displayPrice(draftToReview.price)],
    ["Data", date.split("-").reverse().join("/"), draftToReview.date.split("-").reverse().join("/")],
    ["Descrição", description.trim(), draftToReview.description.trim()],
    [
      kind === "income" || draftToReview.kind === "income" ? "Pagamento / recebimento" : "Forma de pagamento",
      paymentMethodLabel(paymentMethod),
      paymentMethodLabel(draftToReview.paymentMethod),
    ],
    ["Categoria", cleanCategory, draftToReview.category.trim()],
    ...(showInstallmentsComparison
      ? [["Parcelas", installmentLabel(installments), installmentLabel(draftToReview.installments)]]
      : []),
  ];
  const categories = diary.data?.categories ?? [];
  const selectedCategory = categories.includes(cleanCategory) ? cleanCategory : "";
  const quickCategories = selectedCategory
    ? [selectedCategory, ...categories.filter((name) => name !== selectedCategory)].slice(0, 4)
    : categories.slice(0, 4);
  const missingDraftPayment = draftReady && kind === "expense" && !paymentMethod;
  const missingDraftCategory = draftReady && categories.length > 0 && !selectedCategory;
  const fields = {
    price: amount ? "" : "Informe um valor positivo com até duas casas decimais, como 1.234,56.",
    date: date ? "" : isIncome ? "Selecione a data da entrada." : "Selecione a data do gasto.",
    description: description.trim() ? "" : "Informe uma descrição.",
    "payment-method": isIncome || paymentMethod ? "" : "Selecione a forma de pagamento.",
    installments: !showInstallmentsField
      ? ""
      : installmentCount === null
        ? "Informe um número inteiro de parcelas entre 1 e 48."
        : installmentCount >= 2 && amount !== null && amount < installmentCount
          ? `O valor total deve ser de pelo menos ${money(installmentCount)} para ${installmentCount} parcelas.`
          : "",
    category: selectedCategory
      ? ""
      : categories.length === 0
        ? "Cadastre uma categoria pessoal antes de confirmar."
        : "Selecione uma categoria pessoal cadastrada.",
  };
  const preview =
    showInstallmentsField &&
    installmentCount !== null &&
    installmentCount >= 2 &&
    amount !== null &&
    amount >= installmentCount &&
    /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? installmentPreviewText(amount, installmentCount, date)
      : "";
  const convertingToInstallments = Boolean(
    expense &&
      !expense.installmentGroup &&
      showInstallmentsField &&
      installmentCount !== null &&
      installmentCount >= 2,
  );
  const issues = Object.entries(fields).filter(([, issue]) => issue);
  const invalid = (field: keyof typeof fields) => Boolean(attempt && fields[field]);
  const hint = (field: keyof typeof fields) => invalid(field) ? (
    <small className="editor-field-error" id={`editor-${field}-error`}>
      {fields[field]}
    </small>
  ) : null;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const confirmationDialog = confirmation.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    const viewport = window.visualViewport;
    function fitViewport() {
      if (!viewport || viewport.scale !== 1) {
        dialog.style.removeProperty("--editor-viewport");
        dialog.style.removeProperty("--editor-inset");
        return;
      }
      dialog.style.setProperty("--editor-viewport", `${viewport.height}px`);
      dialog.style.setProperty(
        "--editor-inset",
        `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`,
      );
    }
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    fitViewport();
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      confirmationDialog.close();
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useLayoutEffect(() => {
    const dialog = confirmation.current!;
    if (decision) {
      if (!dialog.open) dialog.showModal();
      if (decision === "replace") {
        dialog.scrollTop = 0;
        confirmationTitle.current?.focus({ preventScroll: true });
      } else {
        keepEditing.current?.focus();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [decision]);

  useEffect(() => {
    if (voiceDisabled && view === "voice") {
      setAttempt(0);
      setError("");
      setView("manual");
    }
  }, [voiceDisabled, view]);

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.scrollTop = 0;
    dialog.querySelector<HTMLElement>("[data-editor-focus]")?.focus({ preventScroll: true });
  }, [activeView, draftReady]);

  useLayoutEffect(() => {
    if (!attempt) return;
    (summary.current ?? modal.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid=true]"))?.focus();
  }, [attempt]);

  useLayoutEffect(() => {
    if (!error || saving) return;
    const button = saveButton.current;
    (button && !button.disabled ? button : saveError.current)?.focus();
  }, [error, saving]);

  function show(next: Mode) {
    setAttempt(0);
    setError("");
    setView(next === "voice" && voiceDisabled ? "manual" : next);
  }

  function changeDescription(nextDescription: string) {
    setDescription(nextDescription);
    if (paymentMethodLocked || paymentMethodManual) return;
    const detected = detectPaymentMethod(nextDescription);
    if (detected) {
      setPaymentMethod(detected);
      if (detected !== "credit") setInstallments("1");
      setPaymentMethodAuto(true);
    } else if (paymentMethodAuto) {
      setPaymentMethod("");
      setInstallments("1");
      setPaymentMethodAuto(false);
    }
  }

  function selectKind(next: EntryKind) {
    if (paymentMethodLocked && next === "income") return;
    setKind(next);
    if (next === "income") {
      setInstallments("1");
      setPaymentMethodAuto(false);
    }
  }

  function selectPaymentMethod(next: PaymentMethod) {
    if (paymentMethodLocked) return;
    if (isIncome && paymentMethod === next) {
      setPaymentMethod("");
      setPaymentMethodManual(true);
      setPaymentMethodAuto(false);
      return;
    }
    setPaymentMethod(next);
    setPaymentMethodManual(true);
    setPaymentMethodAuto(false);
    if (next !== "credit") setInstallments("1");
  }

  function applyDraft(draft: EditorFields) {
    setDraftToReview(null);
    setKind(draft.kind);
    setDescription(draft.description);
    setPrice(draft.price);
    setDate(draft.date);
    setCategory(draft.category);
    setPaymentMethod(draft.paymentMethod);
    setPaymentMethodManual(Boolean(draft.paymentMethod));
    setPaymentMethodAuto(false);
    setInstallments(draft.kind === "income" ? "1" : draft.installments);
    setAppliedDraft(draft);
    show("manual");
  }

  function reviewDraft(draft: Draft) {
    const resolvedKind: EntryKind = paymentMethodLocked ? "expense" : resolveDraftKind(draft);
    const resolvedPayment = resolveDraftPaymentMethod(draft, resolvedKind);
    const proposed: EditorFields = {
      kind: resolvedKind,
      description: draft.description || "",
      price: inputPrice(draft.amount),
      date: draft.date || localDate(),
      category: matchCategory(draft.category, categories),
      paymentMethod: resolvedPayment,
      installments:
        resolvedKind === "expense" &&
        resolvedPayment === "credit" &&
        draft.installments != null &&
        Number.isInteger(draft.installments) &&
        draft.installments >= 2 &&
        draft.installments <= 48
          ? String(draft.installments)
          : "1",
    };
    if (changed) setDraftToReview(proposed);
    else applyDraft(proposed);
  }

  function requestClose() {
    if (saving) return;
    if (changed || draftReady) setConfirmClose(true);
    else done();
  }

  function dismissConfirmation() {
    if (confirmClose) {
      setConfirmClose(false);
    } else {
      setDraftToReview(null);
      show("manual");
    }
  }

  async function createInlineCategory() {
    if (creatingCategory || saving || diary.busy || !diary.online) return;
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      setCategoryCreateError("Informe o nome da categoria pessoal.");
      return;
    }
    setCategoryCreateError("");
    setCreatingCategory(true);
    try {
      const created = await diary.createCategory(trimmed);
      setCategory(created.name);
      setNewCategoryName("");
    } catch (err) {
      setCategoryCreateError(message(err));
    } finally {
      setCreatingCategory(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || diary.busy || !diary.online) return;
    setError("");
    if (issues.length || amount === null || (!isIncome && !paymentMethod)) {
      setAttempt((previous) => previous + 1);
      return;
    }
    setSaving(true);
    try {
      if (!expense && !isIncome && paymentMethod === "credit" && installmentCount !== null && installmentCount >= 2) {
        const saved = await diary.saveInstallments({
          id,
          description: description.trim(),
          totalAmount: amount,
          date,
          category: selectedCategory,
          installments: installmentCount,
        });
        done(saved[0]?.date ?? date, installmentCount, "expense");
      } else if (
        expense &&
        !isIncome &&
        !expense.installmentGroup &&
        paymentMethod === "credit" &&
        installmentCount !== null &&
        installmentCount >= 2
      ) {
        const saved = await diary.convertExpenseToInstallments({
          id,
          description: description.trim(),
          totalAmount: amount,
          date,
          category: selectedCategory,
          installments: installmentCount,
        });
        done(saved[0]?.date ?? date, installmentCount, "expense");
      } else {
        const saved = await diary.saveExpense({
          id,
          kind,
          description: description.trim(),
          amount,
          date,
          category: selectedCategory,
          paymentMethod: paymentMethod || null,
        }, Boolean(expense));
        done(saved.date, undefined, kind);
      }
    } catch (err) {
      setError(err instanceof HttpError && err.status === 503
        ? `Falha temporária ao salvar ${isIncome ? "a entrada" : "o gasto"}. Os campos foram mantidos. Tente novamente.`
        : message(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      className="expense-editor"
      ref={modal}
      aria-labelledby="editor-title"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <div className="editor-heading">
        <div>
          <h2
            id="editor-title"
            tabIndex={-1}
            data-editor-focus={
              (activeView === "manual" && draftReady) || (activeView === "voice" && !diary.online)
                ? "" : undefined
            }
          >
            {expense
              ? isIncome ? "Editar entrada" : "Editar gasto"
              : activeView === "voice"
                ? "Registro por voz"
                : draftReady
                  ? "Revisar rascunho"
                  : isIncome ? "Nova entrada" : "Novo gasto"}
          </h2>
          {activeView === "voice" && (
            <p>Diga o valor, a descrição, a forma de pagamento ou recebimento e a categoria.</p>
          )}
        </div>
        <button
          type="button"
          className="text editor-close"
          aria-label="Fechar"
          onClick={requestClose}
          disabled={saving}
        >
          <Icon name="close" />
        </button>
      </div>

      {activeView === "voice" ? (
        <VoiceRecorder diary={diary} onDraft={reviewDraft} onManual={() => show("manual")} />
      ) : (
        <form className="editor-form" onSubmit={submit} noValidate aria-busy={saving}>
          {showVoiceUnavailable && (
            <p className="editor-notice" role="status">
              {voiceDisabledNotice}
            </p>
          )}
          {draftReady && (
            <div className="editor-draft">
              <Icon name="sparkles" />
              <span>
                <strong>Rascunho gerado por IA</strong>
                {draftBannerHint(!price, missingDraftPayment, missingDraftCategory)}
              </span>
            </div>
          )}
          {attempt > 0 && issues.length > 1 && (
            <div className="editor-alert" ref={summary} role="alert" tabIndex={-1}>
              <strong>Confira os campos abaixo.</strong>
              <ul>
                {issues.map(([field, issue]) => (
                  <li key={field}>
                    <a href={`#editor-${field}`} onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(`editor-${field}`)?.focus();
                    }}>{issue}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="editor-field">
            <span className="editor-label" id="editor-kind-label">
              Tipo
            </span>
            <div
              className="editor-kind-toggle"
              role="group"
              aria-labelledby="editor-kind-label"
            >
              <button
                type="button"
                aria-pressed={kind === "expense"}
                disabled={paymentMethodLocked}
                onClick={() => selectKind("expense")}
              >
                Gasto
              </button>
              <button
                type="button"
                aria-pressed={kind === "income"}
                disabled={paymentMethodLocked}
                onClick={() => selectKind("income")}
              >
                Entrada
              </button>
            </div>
            {paymentMethodLocked && (
              <small className="editor-payment-hint">
                Parcelamentos são sempre gastos e não podem ser alterados para entrada.
              </small>
            )}
          </div>
          <div className="editor-fields">
            <div className="editor-field">
              <label htmlFor="editor-price">Valor (R$)</label>
              <input
                id="editor-price"
                value={price}
                data-editor-focus={draftReady ? undefined : ""}
                placeholder="0,00"
                inputMode="decimal"
                onChange={(event) => setPrice(event.target.value)}
                aria-invalid={invalid("price")}
                aria-describedby={invalid("price") ? "editor-price-error" : undefined}
                required
              />
              {hint("price")}
            </div>
            <div className="editor-field">
              <label htmlFor="editor-date">Data</label>
              <input
                id="editor-date"
                type="date"
                value={date}
                required
                onChange={(event) => setDate(event.target.value)}
                aria-invalid={invalid("date")}
                aria-describedby={invalid("date") ? "editor-date-error" : undefined}
              />
              {hint("date")}
            </div>
          </div>
          <div className="editor-field">
            <label htmlFor="editor-description">Descrição</label>
            <input
              id="editor-description"
              value={description}
              onChange={(event) => changeDescription(event.target.value)}
              required
              maxLength={240}
              aria-invalid={invalid("description")}
              aria-describedby={invalid("description") ? "editor-description-error" : undefined}
            />
            {hint("description")}
          </div>
          <div className="editor-field">
            <span className="editor-label" id="editor-payment-method-label">
              {isIncome ? "Forma de recebimento (opcional)" : "Forma de pagamento"}
            </span>
            <div
              id="editor-payment-method"
              className="editor-payment-methods"
              role="group"
              aria-labelledby="editor-payment-method-label"
              data-invalid={invalid("payment-method") ? "true" : undefined}
              aria-describedby={
                invalid("payment-method")
                  ? "editor-payment-method-error"
                  : paymentMethodAuto && paymentMethod
                    ? "editor-payment-method-hint"
                    : undefined
              }
              tabIndex={-1}
            >
              {paymentMethods.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={paymentMethod === option.value}
                  disabled={paymentMethodLocked && option.value !== "credit"}
                  onClick={() => selectPaymentMethod(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {paymentMethodAuto && paymentMethod && (
              <small className="editor-payment-hint" id="editor-payment-method-hint">
                Reconhecido pela descrição: {paymentMethodLabel(paymentMethod)}
              </small>
            )}
            {hint("payment-method")}
          </div>
          {showInstallmentsField && (
            <div className="editor-field">
              <div className="editor-installments-row">
                <label htmlFor="editor-installments">Parcelas</label>
                <small className="editor-installments-hint" id="editor-installments-hint">1 = à vista</small>
              </div>
              <input
                id="editor-installments"
                type="number"
                min={1}
                max={48}
                step={1}
                inputMode="numeric"
                value={installments}
                onChange={(event) => setInstallments(event.target.value)}
                aria-invalid={invalid("installments")}
                aria-describedby={
                  invalid("installments")
                    ? "editor-installments-hint editor-installments-error"
                    : "editor-installments-hint"
                }
              />
              <div className="editor-installment-presets" role="group" aria-label="Parcelas rápidas">
                {[2, 3, 6, 12].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={installmentCount === n}
                    onClick={() => setInstallments(String(n))}
                  >
                    {n}x
                  </button>
                ))}
              </div>
              {hint("installments")}
              {preview && (
                <p className="editor-installment-preview" role="status">
                  {preview}
                </p>
              )}
              {convertingToInstallments && (
                <p className="editor-installment-convert" role="note">
                  Este gasto será convertido em {installmentCount} parcelas no crédito.
                </p>
              )}
            </div>
          )}
          {expense && expense.installmentNumber && expense.installmentTotal ? (
            <p className="editor-installment-note" role="note">
              Parcela {expense.installmentNumber}/{expense.installmentTotal} — alterações valem apenas para esta parcela.
            </p>
          ) : null}
          <div className="editor-field">
            <label htmlFor="editor-category">Categoria</label>
            <select
              id="editor-category"
              value={selectedCategory}
              disabled={categories.length === 0}
              onChange={(event) => setCategory(event.target.value)}
              required
              aria-invalid={invalid("category")}
              aria-describedby={
                invalid("category")
                  ? "editor-category-error"
                  : missingDraftCategory
                    ? "editor-draft-category-hint"
                    : categories.length === 0
                      ? "editor-empty-categories"
                      : undefined
              }
            >
              <option value="">
                {categories.length === 0
                  ? "Nenhuma categoria cadastrada"
                  : "Selecione uma categoria"}
              </option>
              {categories.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            {hint("category")}
          </div>
          {missingDraftCategory && !invalid("category") && (
            <small className="editor-category-hint" id="editor-draft-category-hint">
              Selecione uma categoria pessoal para confirmar este rascunho.
            </small>
          )}
          {categories.length > 0 ? (
            <div className="editor-categories" role="group" aria-label="Categorias pessoais">
              {quickCategories.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={selectedCategory === name}
                  onClick={() => setCategory(name)}
                >
                  <CategoryIcon icon={resolveCategoryIcon(name, diary.data?.categoryIcons)} size={16} />
                  <span>{name}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="editor-empty-categories" id="editor-empty-categories">
              <p>Cadastre uma categoria pessoal antes de registrar lançamentos.</p>
              <div className="editor-inline-category">
                <label htmlFor="editor-new-category">Nova categoria pessoal</label>
                <div className="editor-inline-category-row">
                  <input
                    id="editor-new-category"
                    type="text"
                    maxLength={80}
                    value={newCategoryName}
                    disabled={creatingCategory || saving || diary.busy || !diary.online}
                    aria-invalid={Boolean(categoryCreateError)}
                    aria-describedby={categoryCreateError ? "editor-new-category-error" : undefined}
                    onChange={(event) => {
                      setNewCategoryName(event.target.value);
                      if (categoryCreateError) setCategoryCreateError("");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void createInlineCategory();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="primary"
                    disabled={creatingCategory || saving || diary.busy || !diary.online}
                    onClick={() => void createInlineCategory()}
                  >
                    {creatingCategory ? "Criando…" : "Criar categoria"}
                  </button>
                </div>
                {categoryCreateError && (
                  <p className="editor-field-error" id="editor-new-category-error" role="alert">
                    {categoryCreateError}
                  </p>
                )}
              </div>
              {onManageCategories && (
                <button type="button" className="secondary" onClick={onManageCategories}>
                  Gerenciar categorias
                </button>
              )}
            </div>
          )}
          {!diary.online && (
            <p className="editor-alert" role="status">
              {isIncome ? "Reconecte para salvar a entrada." : "Reconecte para salvar o gasto."}
            </p>
          )}
          {error && <p className="editor-alert" role="alert" ref={saveError} tabIndex={-1}>{error}</p>}
          <div className="editor-actions">
            <button
              type="submit"
              ref={saveButton}
              className="primary"
              disabled={saving || diary.busy || !diary.online}
            >
              {saving
                ? "Salvando…"
                : expense
                  ? convertingToInstallments
                    ? `Salvar em ${installmentCount} parcelas`
                    : "Salvar alterações"
                  : isIncome
                    ? "Confirmar entrada"
                    : showInstallmentsField && installmentCount !== null && installmentCount >= 2
                      ? `Confirmar ${installmentCount} parcelas`
                      : "Confirmar gasto"}
              {!saving && <Icon name="check" />}
            </button>
            {draftReady ? (
              <button
                type="button"
                className="text"
                disabled={saving}
                onClick={() => changed ? requestClose() : done()}
              >
                Descartar rascunho
              </button>
            ) : !expense && !voiceDisabled && (
              <button
                type="button"
                className="text editor-mode"
                disabled={saving || diary.busy || !diary.online}
                onClick={() => show("voice")}
              >
                <Icon name="mic" /> Registrar por voz
              </button>
            )}
          </div>
        </form>
      )}
      <dialog
        className="editor-confirmation"
        ref={confirmation}
        aria-labelledby="editor-confirmation-title"
        aria-describedby="editor-confirmation-description"
        onCancel={(event) => {
          event.preventDefault();
          event.stopPropagation();
          dismissConfirmation();
        }}
      >
        <h2 id="editor-confirmation-title" ref={confirmationTitle} tabIndex={-1}>
          {confirmClose
            ? draftReady ? "Descartar rascunho?" : "Descartar preenchimento?"
            : "Usar o rascunho da gravação?"}
        </h2>
        <p id="editor-confirmation-description">
          {confirmClose
            ? "O que está neste formulário será descartado."
            : "Ao usar o rascunho, estes serão os novos valores do formulário."}
        </p>
        {!confirmClose && comparison && (
          <table className="editor-comparison" aria-label="Comparação dos campos">
            <thead>
              <tr>
                <th scope="col">Campo</th>
                <th scope="col" aria-label="Preenchimento atual">Atual</th>
                <th scope="col">Rascunho de voz</th>
              </tr>
            </thead>
            <tbody>
              {comparison.map(([field, current, proposed]) => (
                <tr key={field}>
                  <th scope="row">{field}</th>
                  <td>{current || "Em branco"}</td>
                  <td>{proposed || "Em branco"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="editor-actions">
          <button
            type="button"
            className="primary"
            ref={keepEditing}
            onClick={dismissConfirmation}
          >
            {confirmClose ? "Continuar editando" : "Manter meu preenchimento"}
          </button>
          {confirmClose ? (
            <button type="button" className="text editor-discard" onClick={() => done()}>
              Descartar e fechar
            </button>
          ) : draftToReview && (
            <button type="button" className="secondary" onClick={() => applyDraft(draftToReview)}>
              Usar rascunho
            </button>
          )}
        </div>
      </dialog>
    </dialog>
  );
}
