import { useId, useState, type KeyboardEvent } from "react";
import { categoryTone, money, topCategoryGroups, type EntryKind } from "./domain";
import { Icon } from "./Icon";

const percent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});

const compactNumber = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
});

export function CategoryDot({
  category,
  tone,
}: {
  category?: string;
  tone?: string | number;
}) {
  const resolvedTone =
    tone !== undefined
      ? String(tone)
      : category !== undefined
        ? String(categoryTone(category))
        : "1";
  return (
    <span
      aria-hidden="true"
      className="category-dot"
      data-tone={resolvedTone}
    />
  );
}

function formatShare(share: number) {
  return share < 0.001 ? "< 0,1%" : percent.format(share);
}

function formatBarAmount(amount: number, count: number) {
  if (amount >= 100_000_000) {
    return `R$ ${compactNumber.format(amount / 100_000_000)}M`;
  }
  if (amount >= 100_000) {
    return count >= 5
      ? `R$ ${compactNumber.format(amount / 100_000)}k`
      : `R$ ${compactNumber.format(amount / 100_000)} mil`;
  }
  if (count >= 5) {
    return `R$ ${Math.round(amount / 100)}`;
  }
  return money(amount);
}

function truncateBarLabel(label: string, count: number) {
  const maxChars = count >= 6 ? 7 : count === 5 ? 9 : count === 4 ? 11 : 14;
  if (label.length <= maxChars) return label;
  return `${label.slice(0, maxChars - 1)}…`;
}

function activateOnKey(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    action();
  }
}

export function Breakdown({
  groups,
  total,
  selected,
  onSelect,
  onViewFiltered,
  ready,
  kind = "expense",
  onKindChange,
}: {
  groups: [string, number][];
  total: number;
  selected?: string | null;
  onSelect: (category: string) => void;
  onViewFiltered?: () => void;
  ready: boolean;
  kind?: EntryKind;
  onKindChange?: (kind: EntryKind) => void;
}) {
  const title = useId();
  const otherListId = useId();
  const [mode, setMode] = useState<"donut" | "bars">("donut");
  const [showOther, setShowOther] = useState(false);

  const isIncome = kind === "income";
  const nounPlural = isIncome ? "entradas" : "gastos";
  const opensHistory = selected === undefined;
  const slices = total > 0 ? topCategoryGroups(groups, 5) : [];
  const topSlices = slices.filter((slice) => !slice.isOther);
  const otherSlice = slices.find((slice) => slice.isOther) ?? null;
  const otherMembers = otherSlice ? new Set(otherSlice.members) : null;
  const otherEntries = otherMembers
    ? groups.filter(([name]) => otherMembers.has(name))
    : [];
  const otherExpanded =
    showOther || Boolean(selected && otherMembers?.has(selected));

  const donutRadius = 46;
  const circumference = 2 * Math.PI * donutRadius;
  let cumulativeArc = 0;
  const donutSegments = slices.map((slice) => {
    const share = total > 0 ? slice.amount / total : 0;
    const arcLength = share * circumference;
    const gap = slices.length > 1 && arcLength > 4 ? 1.6 : 0;
    const dash = Math.max(0, arcLength - gap);
    const offset = -cumulativeArc;
    cumulativeArc += arcLength;
    return {
      key: slice.key,
      tone: slice.isOther ? "other" : String(categoryTone(slice.key)),
      dashArray: `${dash.toFixed(2)} ${(circumference - dash).toFixed(2)}`,
      dashOffset: offset.toFixed(2),
    };
  });

  const barViewWidth = 330;
  const barViewHeight = 184;
  const barPadX = 8;
  const barChartTop = 26;
  const barChartBottom = 148;
  const barMaxHeight = barChartBottom - barChartTop;
  const maxSliceAmount = slices.reduce((max, slice) => Math.max(max, slice.amount), 1);
  const slotWidth = slices.length > 0 ? (barViewWidth - barPadX * 2) / slices.length : 0;
  const barWidth = Math.min(34, Math.max(20, slotWidth * 0.56));

  function renderLegendRow(category: string, value: number) {
    const share = value / total;
    const amount = money(value);
    const shareLabel = formatShare(share);
    const active = selected === category;
    const action = opensHistory
      ? `Ver ${nounPlural} de ${category} no histórico`
      : `Filtrar ${isIncome ? "entradas" : "gastos"} recentes por ${category}`;
    return (
      <li key={category}>
        <button
          type="button"
          className="legend-item"
          aria-label={`${action}, ${amount}, ${shareLabel}`}
          aria-pressed={opensHistory ? undefined : active}
          onClick={() => onSelect(category)}
        >
          <span className="legend-details">
            <span className="legend-category">
              <CategoryDot category={category} />
              <span>{category}</span>
            </span>
            <span className="legend-amount">
              <b>{amount}</b>
              <span>{shareLabel}</span>
            </span>
            {opensHistory && <Icon name="chevronRight" size={14} className="legend-next" />}
          </span>
        </button>
        {active && onViewFiltered && (
          <button type="button" className="text legend-action" onClick={onViewFiltered}>
            {isIncome ? "Ver entradas filtradas" : "Ver gastos filtrados"}
          </button>
        )}
      </li>
    );
  }

  return (
    <section className="breakdown" aria-labelledby={title}>
      <div className="dashboard-card-heading">
        <h2 id={title}>Por categoria</h2>
        <div className="breakdown-header-actions">
          {onKindChange && (
            <div className="breakdown-kind-toggle" role="group" aria-label="Tipo no gráfico por categoria">
              <button
                type="button"
                aria-pressed={kind === "expense"}
                onClick={() => onKindChange("expense")}
              >
                Gastos
              </button>
              <button
                type="button"
                aria-pressed={kind === "income"}
                onClick={() => onKindChange("income")}
              >
                Entradas
              </button>
            </div>
          )}
          {groups.length > 0 && (
            <>
              <button
                type="button"
                className="secondary chart-mode-toggle"
                aria-label={
                  mode === "donut"
                    ? "Alternar para gráfico de barras"
                    : "Alternar para gráfico circular"
                }
                aria-pressed={mode === "bars"}
                onClick={() => setMode((current) => (current === "donut" ? "bars" : "donut"))}
              >
                <Icon name={mode === "donut" ? "bars" : "donut"} size={20} />
              </button>
              <span className="sr-only" aria-live="polite">
                {mode === "donut" ? "Gráfico circular ativo" : "Gráfico de barras ativo"}
              </span>
            </>
          )}
        </div>
      </div>
      {groups.length > 0 && (
        <p className="breakdown-hint">
          {opensHistory
            ? `Escolha uma categoria para abrir o Histórico filtrado por ${nounPlural}.`
            : `Escolha uma categoria para filtrar ${isIncome ? "as entradas" : "os gastos"} recentes.`}
        </p>
      )}
      {groups.length ? (
        <div
          className={
            mode === "donut"
              ? "breakdown-content with-donut"
              : "breakdown-content with-bars"
          }
        >
          {mode === "donut" ? (
            <div className="category-donut">
              <svg
                viewBox="0 0 120 120"
                className="category-donut-svg"
                aria-hidden="true"
              >
                <circle className="donut-track" cx="60" cy="60" r={donutRadius} />
                <g transform="rotate(-90 60 60)">
                  {donutSegments.map((segment) => (
                    <circle
                      key={segment.key}
                      className="donut-segment"
                      data-tone={segment.tone}
                      cx="60"
                      cy="60"
                      r={donutRadius}
                      strokeDasharray={segment.dashArray}
                      strokeDashoffset={segment.dashOffset}
                    />
                  ))}
                </g>
              </svg>
              <span className="category-donut-center" aria-hidden="true">
                <b>{groups.length}</b>
                {groups.length === 1 ? "categoria" : "categorias"}
              </span>
            </div>
          ) : (
            <div className="category-bars">
              <svg
                viewBox={`0 0 ${barViewWidth} ${barViewHeight}`}
                className="category-bars-svg"
                role="group"
                aria-label={isIncome ? "Gráfico de barras de entradas por categoria" : "Gráfico de barras por categoria"}
              >
                <line
                  x1={barPadX}
                  y1={barChartBottom}
                  x2={barViewWidth - barPadX}
                  y2={barChartBottom}
                  className="chart-axis"
                  aria-hidden="true"
                />
                {slices.map((slice, index) => {
                  const slotX = barPadX + index * slotWidth;
                  const centerX = slotX + slotWidth / 2;
                  const barHeight = Math.max(
                    8,
                    Math.round((slice.amount / maxSliceAmount) * barMaxHeight),
                  );
                  const barX = centerX - barWidth / 2;
                  const barY = barChartBottom - barHeight;
                  const tone = slice.isOther ? "other" : String(categoryTone(slice.key));
                  const isActive = slice.isOther
                    ? otherExpanded
                    : selected === slice.key;
                  const labelText = truncateBarLabel(slice.label, slices.length);
                  const amountText = formatBarAmount(slice.amount, slices.length);
                  const ariaLabel = slice.isOther
                    ? `${otherExpanded ? "Recolher" : "Expandir"} Outras (${otherEntries.length} ${otherEntries.length === 1 ? "categoria" : "categorias"}), ${money(slice.amount)}`
                    : `${opensHistory ? `Ver ${nounPlural} de ${slice.label} no histórico` : `Filtrar por ${slice.label}`}, ${money(slice.amount)}`;
                  const handleActivate = () => {
                    if (slice.isOther) setShowOther((current) => !current);
                    else onSelect(slice.key);
                  };

                  return (
                    <g
                      key={slice.key}
                      role="button"
                      tabIndex={0}
                      className="bar-column"
                      data-tone={tone}
                      data-active={isActive ? "true" : undefined}
                      aria-label={ariaLabel}
                      aria-expanded={slice.isOther ? otherExpanded : undefined}
                      aria-pressed={slice.isOther ? undefined : opensHistory ? undefined : isActive}
                      onClick={handleActivate}
                      onKeyDown={(event) => activateOnKey(event, handleActivate)}
                    >
                      <title>{`${slice.label}: ${money(slice.amount)}`}</title>
                      <rect
                        x={slotX}
                        y={0}
                        width={slotWidth}
                        height={barViewHeight}
                        className="bar-hit"
                      />
                      <text
                        x={centerX}
                        y={barY - 6}
                        textAnchor="middle"
                        fontSize="13"
                        className="bar-amount-label"
                      >
                        {amountText}
                      </text>
                      <rect
                        x={barX}
                        y={barY}
                        width={barWidth}
                        height={barHeight}
                        rx="6"
                        className="bar-rect"
                      />
                      <text
                        x={centerX}
                        y={168}
                        textAnchor="middle"
                        fontSize="13"
                        className="bar-category-label"
                      >
                        {labelText}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          <ul className="legend" aria-label={isIncome ? "Participação de entradas por categoria" : "Participação por categoria"}>
            {topSlices.map((slice) => renderLegendRow(slice.key, slice.amount))}
            {otherSlice && (
              <li className="legend-other-group">
                <button
                  type="button"
                  className="legend-item legend-other-toggle"
                  aria-expanded={otherExpanded}
                  aria-controls={otherExpanded ? otherListId : undefined}
                  onClick={() => setShowOther((current) => !current)}
                >
                  <span className="legend-details">
                    <span className="legend-category">
                      <CategoryDot tone="other" />
                      <span>
                        Outras ({otherEntries.length}{" "}
                        {otherEntries.length === 1 ? "categoria" : "categorias"})
                      </span>
                    </span>
                    <span className="legend-amount">
                      <b>{money(otherSlice.amount)}</b>
                      <span>{formatShare(otherSlice.amount / total)}</span>
                    </span>
                    <Icon
                      name="chevronRight"
                      size={14}
                      className={
                        otherExpanded
                          ? "legend-next legend-chevron-open"
                          : "legend-next"
                      }
                    />
                  </span>
                </button>
                {otherExpanded && (
                  <ul
                    id={otherListId}
                    className="legend legend-other-list"
                    aria-label="Outras categorias"
                  >
                    {otherEntries.map(([category, value]) =>
                      renderLegendRow(category, value),
                    )}
                  </ul>
                )}
              </li>
            )}
          </ul>
        </div>
      ) : (
        <div className="dashboard-empty">
          <span className="dashboard-mark" aria-hidden="true"><Icon name="chart" /></span>
          <p>{ready ? (isIncome ? "Sem entradas neste período." : "Sem gastos neste período.") : "Aguardando histórico."}</p>
        </div>
      )}
    </section>
  );
}
