import { useId, useRef, useState, type RefObject } from "react";
import { message } from "./api";
import { CategoryDot } from "./Breakdown";
import { CategoryIcon, resolveCategoryIcon } from "./categoryIcons";
import {
  categoryTone,
  entryKind,
  localDate,
  money,
  normalizeSearch,
  paymentMethodLabel,
  signedMoney,
  type Expense,
} from "./domain";
import { Icon } from "./Icon";

const dayMonthFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
});

const weekdayFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
});

function cleanShort(text: string) {
  return text.replace(/\.$/, "");
}

function formatDayHeader(isoDate: string) {
  const todayDate = new Date();
  const today = localDate(todayDate);
  const yesterdayDate = new Date(todayDate);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = localDate(yesterdayDate);

  const parsed = new Date(isoDate + "T12:00:00");
  const dayMonth = cleanShort(dayMonthFormat.format(parsed));

  if (isoDate === today) return `Hoje · ${dayMonth}`;
  if (isoDate === yesterday) return `Ontem · ${dayMonth}`;

  const weekday = cleanShort(weekdayFormat.format(parsed));
  const capitalized = weekday.charAt(0).toLocaleUpperCase("pt-BR") + weekday.slice(1);
  return `${capitalized} · ${dayMonth}`;
}

export function ExpenseHistory({
  rows,
  ready,
  busy,
  online,
  category,
  onClear,
  hasFilters = false,
  onClearFilters,
  onEdit,
  onDelete,
  onDeleteGroup,
  installmentCounts,
  categoryIcons,
  periodLabel,
  recent = false,
  searchControlled = false,
  searchQuery = "",
  onHistory,
  headingRef,
}: {
  rows: Expense[];
  ready: boolean;
  busy: boolean;
  online: boolean;
  category: string | null;
  onClear: () => void;
  hasFilters?: boolean;
  onClearFilters?: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: string) => Promise<void>;
  onDeleteGroup?: (groupId: string) => Promise<void>;
  installmentCounts?: Map<string, number>;
  categoryIcons?: Record<string, string>;
  periodLabel?: string;
  recent?: boolean;
  searchControlled?: boolean;
  searchQuery?: string;
  onHistory?: () => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
}) {
  const title = useId();
  const internalHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? internalHeading;
  const deleteTrigger = useRef<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deletedMessage, setDeletedMessage] = useState("");
  const [search, setSearch] = useState("");
  const activeSearch = searchControlled ? searchQuery : search;
  const query = normalizeSearch(activeSearch.trim());
  const matchingRows =
    !searchControlled && query
      ? rows.filter((row) =>
          [row.description, row.category, paymentMethodLabel(row.paymentMethod)].some((text) =>
            normalizeSearch(text).includes(query),
          ),
        )
      : rows;
  const visibleRows = recent ? matchingRows.slice(0, 4) : matchingRows;
  const hasAnyFilter = Boolean(query || category || hasFilters);
  const groups = new Map<string, Expense[]>();

  for (const row of visibleRows) {
    const group = groups.get(row.date);
    if (group) group.push(row);
    else groups.set(row.date, [row]);
  }

  function toggleExpanded(id: string) {
    setDeleteError("");
    setDeleting((current) => (current === id ? current : null));
    setExpandedId((current) => {
      if (current === id) {
        setDeleting(null);
        return null;
      }
      return id;
    });
  }

  async function remove(id: string, options: { isInstallment?: boolean; isIncome?: boolean } = {}) {
    setDeleteError("");
    try {
      await onDelete(id);
      deleteTrigger.current = null;
      setDeleting(null);
      setExpandedId(null);
      setDeletedMessage(
        options.isIncome
          ? "Entrada excluída."
          : options.isInstallment
            ? "Parcela excluída."
            : "Gasto excluído.",
      );
      heading.current?.focus();
    } catch (error) {
      setDeleteError(message(error));
    }
  }

  async function removeGroup(groupId: string) {
    if (!onDeleteGroup) return;
    setDeleteError("");
    try {
      await onDeleteGroup(groupId);
      deleteTrigger.current = null;
      setDeleting(null);
      setExpandedId(null);
      setDeletedMessage("Parcelamento excluído.");
      heading.current?.focus();
    } catch (error) {
      setDeleteError(message(error));
    }
  }

  return (
    <section className="history" aria-labelledby={title}>
      <div className="dashboard-card-heading">
        <h2 id={title} ref={heading} tabIndex={-1}>{recent ? "Lançamentos recentes" : "Histórico de lançamentos"}</h2>
        {recent && onHistory ? (
          <button type="button" className="text history-link" onClick={onHistory}>
            Ver histórico <Icon name="arrowRight" />
          </button>
        ) : (
          <span className="history-count" role="status">
            {ready ? `${matchingRows.length} ${matchingRows.length === 1 ? "lançamento" : "lançamentos"}` : "—"}
          </span>
        )}
      </div>
      {!recent && !searchControlled && (
        <label className="history-search">
          <span>Buscar no histórico</span>
          <input
            type="search"
            placeholder="Descrição, categoria ou pagamento"
            value={search}
            disabled={!ready}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
        </label>
      )}
      {category && (
        <div className="history-filter">
          <span><CategoryDot category={category} /> {category}</span>
          <button type="button" className="text" onClick={onClear}>Limpar filtro</button>
        </div>
      )}
      <div className="history-feedback" role="status">
        {deletedMessage}
      </div>
      {!ready || !visibleRows.length ? (
        <div className="dashboard-empty">
          <span className="dashboard-mark" aria-hidden="true"><Icon name="receipt" /></span>
          <p>
            {!ready
              ? busy ? "Consultando lançamentos…" : "Nenhuma cópia do histórico disponível."
              : query
                ? "Nenhum lançamento corresponde à busca."
                : hasFilters
                  ? "Nenhum lançamento corresponde aos filtros aplicados."
                  : category
                    ? "Nenhum lançamento nesta categoria no período."
                    : `Nenhum lançamento em ${periodLabel ?? "seu histórico neste período"}.`}
          </p>
          {ready && hasAnyFilter && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSearch("");
                onClearFilters?.();
                if (category) onClear();
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="expense-groups">
          {Array.from(groups, ([date, expenses]) => {
            let dayIncome = 0;
            let dayExpense = 0;
            for (const item of expenses) {
              if (entryKind(item) === "income") dayIncome += item.amount;
              else dayExpense += item.amount;
            }
            const isIncomeOnly = dayIncome > 0 && dayExpense === 0;
            const isMixedDay = dayIncome > 0 && dayExpense > 0;
            const dayNet = dayIncome - dayExpense;
            const dayTotalLabel = isIncomeOnly
              ? signedMoney(dayIncome, true)
              : isMixedDay
                ? signedMoney(dayNet, true)
                : money(dayExpense);
            const dayTotalTone = isIncomeOnly
              ? "income"
              : isMixedDay
                ? dayNet > 0
                  ? "income"
                  : dayNet < 0
                    ? "negative"
                    : "neutral"
                : undefined;
            return (
              <div className="expense-day" key={date}>
                <div className="expense-day-header">
                  <h3><time dateTime={date}>{formatDayHeader(date)}</time></h3>
                  <span className="expense-day-total" data-kind={dayTotalTone}>
                    {dayTotalLabel}
                  </span>
                </div>
                <ul className="expense-list">
                  {expenses.map((row) => {
                    const isIncome = entryKind(row) === "income";
                    const isExpanded = expandedId === row.id;
                    const drawerId = `${title}-drawer-${row.id}`;
                    const groupCount = row.installmentGroup
                      ? (installmentCounts?.get(row.installmentGroup) ?? 0)
                      : 0;
                    const canDeleteGroup = Boolean(
                      row.installmentGroup && groupCount > 1 && onDeleteGroup,
                    );
                    return (
                      <li
                        key={row.id}
                        className="expense-item"
                        data-expanded={isExpanded ? "true" : undefined}
                        data-kind={isIncome ? "income" : "expense"}
                      >
                        <div className="expense-row">
                          <span
                            className="expense-icon"
                            data-tone={String(categoryTone(row.category))}
                            aria-hidden="true"
                          >
                            <CategoryIcon icon={resolveCategoryIcon(row.category, categoryIcons)} size={18} />
                          </span>
                          <div className="expense-main">
                            <h4 id={`${title}-${row.id}`} className="expense-title">
                              <button
                                type="button"
                                className="expense-toggle"
                                aria-expanded={isExpanded}
                                aria-controls={isExpanded ? drawerId : undefined}
                                onClick={() => toggleExpanded(row.id)}
                              >
                                {row.description}
                              </button>
                            </h4>
                            <div className="expense-meta">
                              <span>{row.category}</span>
                              {isIncome && (
                                <>
                                  <span className="expense-meta-sep" aria-hidden="true">·</span>
                                  <span className="expense-kind-badge">Entrada</span>
                                </>
                              )}
                              {row.paymentMethod ? (
                                <>
                                  <span className="expense-meta-sep" aria-hidden="true">·</span>
                                  <span className="expense-payment">
                                    {paymentMethodLabel(row.paymentMethod)}
                                  </span>
                                </>
                              ) : null}
                              {row.installmentNumber && row.installmentTotal ? (
                                <>
                                  <span className="expense-meta-sep" aria-hidden="true">·</span>
                                  <span className="expense-installment">
                                    <span aria-hidden="true">
                                      {row.installmentNumber}/{row.installmentTotal}
                                    </span>
                                    <span className="sr-only">
                                      {`Parcela ${row.installmentNumber} de ${row.installmentTotal}`}
                                    </span>
                                  </span>
                                </>
                              ) : null}
                            </div>
                          </div>
                          <strong
                            className="expense-amount"
                            data-kind={isIncome ? "income" : "expense"}
                          >
                            {isIncome ? signedMoney(row.amount, true) : money(row.amount)}
                          </strong>
                          <Icon name="chevronDown" size={16} className="expense-chevron" />
                        </div>
                        {isExpanded && (
                          <div id={drawerId} className="expense-drawer">
                            {online ? (
                              deleting === row.id ? (
                                <div className="expense-confirm">
                                  <span>
                                    {canDeleteGroup
                                      ? "Excluir esta parcela ou todo o parcelamento?"
                                      : isIncome
                                        ? "Excluir esta entrada?"
                                        : "Excluir este gasto?"}
                                  </span>
                                  {canDeleteGroup ? (
                                    <>
                                      <button
                                        type="button"
                                        className="danger"
                                        disabled={busy}
                                        onClick={() => void remove(row.id, { isInstallment: true })}
                                      >Excluir só esta</button>
                                      <button
                                        type="button"
                                        className="danger danger-solid"
                                        disabled={busy}
                                        onClick={() => void removeGroup(row.installmentGroup!)}
                                      >{`Excluir todas (${groupCount})`}</button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      className="danger danger-solid"
                                      disabled={busy}
                                      onClick={() => void remove(row.id, { isIncome })}
                                    >Sim, excluir</button>
                                  )}
                                  <button
                                    type="button"
                                    className="secondary"
                                    autoFocus
                                    disabled={busy}
                                    onClick={() => {
                                      setDeleting(null);
                                      setDeleteError("");
                                    }}
                                  >Cancelar</button>
                                  {deleteError && <p role="alert">{deleteError}</p>}
                                </div>
                              ) : (
                                <div className="expense-actions">
                                  <button
                                    type="button"
                                    className="secondary"
                                    aria-describedby={`${title}-${row.id}`}
                                    disabled={busy}
                                    onClick={() => onEdit(row)}
                                  >
                                    <Icon name="edit" size={16} />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    aria-describedby={`${title}-${row.id}`}
                                    disabled={busy}
                                    ref={(button) => {
                                      if (button && deleteTrigger.current === row.id) {
                                        deleteTrigger.current = null;
                                        button.focus();
                                      }
                                    }}
                                    onClick={() => {
                                      deleteTrigger.current = row.id;
                                      setDeletedMessage("");
                                      setDeleteError("");
                                      setDeleting(row.id);
                                    }}
                                  >
                                    <Icon name="trash" size={16} />
                                    <span>Excluir</span>
                                  </button>
                                </div>
                              )
                            ) : (
                              <p className="expense-drawer-note">
                                Modo offline — edição indisponível.
                              </p>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          {recent && matchingRows.length > 4 && (
            <p className="history-recent-note">
              {`Mostrando 4 de ${matchingRows.length} lançamentos`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
