import { useId, useRef, useState, type RefObject } from "react";
import { message } from "./api";
import { CategoryDot } from "./Breakdown";
import { CategoryIcon, resolveCategoryIcon } from "./categoryIcons";
import { categoryTone, money, paymentMethodLabel, type Expense } from "./domain";
import { Icon } from "./Icon";

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "numeric",
  month: "long",
});

function normalizeSearch(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export function ExpenseHistory({
  rows,
  ready,
  busy,
  online,
  category,
  onClear,
  onEdit,
  onDelete,
  onDeleteGroup,
  installmentCounts,
  categoryIcons,
  periodLabel,
  recent = false,
  onHistory,
  headingRef,
}: {
  rows: Expense[];
  ready: boolean;
  busy: boolean;
  online: boolean;
  category: string | null;
  onClear: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: string) => Promise<void>;
  onDeleteGroup?: (groupId: string) => Promise<void>;
  installmentCounts?: Map<string, number>;
  categoryIcons?: Record<string, string>;
  periodLabel?: string;
  recent?: boolean;
  onHistory?: () => void;
  headingRef?: RefObject<HTMLHeadingElement | null>;
}) {
  const title = useId();
  const internalHeading = useRef<HTMLHeadingElement>(null);
  const heading = headingRef ?? internalHeading;
  const deleteTrigger = useRef<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deletedMessage, setDeletedMessage] = useState("");
  const [search, setSearch] = useState("");
  const query = normalizeSearch(search.trim());
  const matchingRows = query ? rows.filter((row) =>
    [row.description, row.category, paymentMethodLabel(row.paymentMethod)].some((text) =>
      normalizeSearch(text).includes(query),
    )
  ) : rows;
  const visibleRows = recent ? matchingRows.slice(0, 4) : matchingRows;
  const groups = new Map<string, Expense[]>();

  for (const row of visibleRows) {
    const group = groups.get(row.date);
    if (group) group.push(row);
    else groups.set(row.date, [row]);
  }

  async function remove(id: string, isInstallment = false) {
    setDeleteError("");
    try {
      await onDelete(id);
      deleteTrigger.current = null;
      setDeleting(null);
      setDeletedMessage(isInstallment ? "Parcela excluída." : "Gasto excluído.");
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
      setDeletedMessage("Parcelamento excluído.");
      heading.current?.focus();
    } catch (error) {
      setDeleteError(message(error));
    }
  }

  return (
    <section className="history" aria-labelledby={title}>
      <div className="dashboard-card-heading">
        <h2 id={title} ref={heading} tabIndex={-1}>{recent ? "Gastos recentes" : "Histórico de gastos"}</h2>
        {recent && onHistory ? (
          <button type="button" className="text history-link" onClick={onHistory}>
            Ver histórico <Icon name="arrowRight" />
          </button>
        ) : (
          <span className="history-count" role="status">
            {ready ? `${matchingRows.length} ${matchingRows.length === 1 ? "gasto" : "gastos"}` : "—"}
          </span>
        )}
      </div>
      {!recent && (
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
              ? busy ? "Consultando gastos…" : "Nenhuma cópia do histórico disponível."
              : query
                ? "Nenhum gasto corresponde à busca."
                : category
                  ? "Nenhum gasto nesta categoria no período."
                  : `Nenhum gasto em ${periodLabel ?? "seu histórico neste período"}.`}
          </p>
        </div>
      ) : (
        <div className="expense-groups">
          {Array.from(groups, ([date, expenses]) => (
            <div className="expense-day" key={date}>
              <h3><time dateTime={date}>{dateFormat.format(new Date(date + "T12:00:00"))}</time></h3>
              <ul className="expense-list">
                {expenses.map((row) => {
                  const groupCount = row.installmentGroup
                    ? (installmentCounts?.get(row.installmentGroup) ?? 0)
                    : 0;
                  const canDeleteGroup = Boolean(
                    row.installmentGroup && groupCount > 1 && onDeleteGroup,
                  );
                  return (
                  <li key={row.id} className="expense-item">
                    <span
                      className="expense-icon"
                      data-tone={String(categoryTone(row.category))}
                      aria-hidden="true"
                    >
                      <CategoryIcon icon={resolveCategoryIcon(row.category, categoryIcons)} size={18} />
                    </span>
                    <div className="expense-main">
                      <h4 id={`${title}-${row.id}`}>{row.description}</h4>
                      <div className="expense-meta">
                        <span>{row.category}</span>
                        {row.paymentMethod ? (
                          <span className="expense-payment">
                            {paymentMethodLabel(row.paymentMethod)}
                          </span>
                        ) : null}
                        {row.installmentNumber && row.installmentTotal ? (
                          <span
                            className="expense-installment"
                            aria-label={`Parcela ${row.installmentNumber} de ${row.installmentTotal}`}
                          >
                            {row.installmentNumber}/{row.installmentTotal}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <strong className="expense-amount">{money(row.amount)}</strong>
                    {online && (
                      deleting === row.id ? (
                        <div className="expense-confirm">
                          <span>
                            {canDeleteGroup
                              ? "Excluir esta parcela ou todo o parcelamento?"
                              : "Excluir este gasto?"}
                          </span>
                          {canDeleteGroup ? (
                            <>
                              <button
                                type="button"
                                className="danger"
                                disabled={busy}
                                onClick={() => void remove(row.id, true)}
                              >Excluir só esta</button>
                              <button
                                type="button"
                                className="danger"
                                disabled={busy}
                                onClick={() => void removeGroup(row.installmentGroup!)}
                              >{`Excluir todas (${groupCount})`}</button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="danger"
                              disabled={busy}
                              onClick={() => void remove(row.id)}
                            >Sim, excluir</button>
                          )}
                          <button
                            type="button"
                            className="text"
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
                            className="text"
                            aria-label="Editar"
                            aria-describedby={`${title}-${row.id}`}
                            disabled={busy}
                            onClick={() => onEdit(row)}
                          ><Icon name="edit" /></button>
                          <button
                            type="button"
                            className="text expense-delete"
                            aria-label="Excluir"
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
                          ><Icon name="trash" /></button>
                        </div>
                      )
                    )}
                  </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
