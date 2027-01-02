import { useId, useRef, useState, type KeyboardEvent } from "react";
import { CategoryDot } from "./Breakdown";
import {
  evolutionSeries,
  money,
  sampleTickIndices,
  type EntryKind,
  type Expense,
  type Period,
} from "./domain";

const compactNumber = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
});

const seriesDashPatterns = [undefined, "6 4", "2 3", "8 3 2 3"] as const;

function niceCeiling(maxCents: number): number {
  if (maxCents <= 0) return 100;
  const reais = maxCents / 100;
  if (reais < 2) {
    return Math.ceil(reais * 2) * 50;
  }
  const magnitude = Math.pow(10, Math.floor(Math.log10(reais)));
  const normalized = reais / magnitude;
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const step = steps.find((candidate) => candidate >= normalized) ?? 10;
  return Math.round(step * magnitude * 100);
}

function formatAxisMoney(amountCents: number): string {
  if (amountCents === 0) return "R$ 0";
  if (amountCents >= 100_000_000) {
    return `R$ ${compactNumber.format(amountCents / 100_000_000)}M`;
  }
  if (amountCents >= 100_000) {
    return `R$ ${compactNumber.format(amountCents / 100_000)}k`;
  }
  if (amountCents % 100 === 0) {
    return `R$ ${Math.trunc(amountCents / 100)}`;
  }
  return `R$ ${(amountCents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function activatePointOnKey(event: KeyboardEvent<SVGGElement>, action: () => void) {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    action();
  }
}

export function EvolutionChart({
  rows,
  period,
  selectedCategories = [],
  kindFilter = "all",
  onSelectCategory,
}: {
  rows: Expense[];
  period: Period;
  selectedCategories?: string[];
  kindFilter?: EntryKind | "all";
  onSelectCategory?: (category: string) => void;
}) {
  const titleId = useId();
  const pointRefs = useRef(new Map<string, SVGGElement>());
  const [selectedPoint, setSelectedPoint] = useState<{
    seriesId: string;
    key: string;
  } | null>(null);

  const data = evolutionSeries(rows, period, selectedCategories, kindFilter);
  const { buckets, series, maxAmount } = data;
  const hasData = buckets.length > 0 && series.length > 0;

  let activeSeries = series[0] ?? null;
  let activePoint = activeSeries?.points[activeSeries.points.length - 1] ?? null;
  if (selectedPoint && hasData) {
    const matchedSeries = series.find((entry) => entry.id === selectedPoint.seriesId);
    const matchedPoint = matchedSeries?.points.find(
      (point) => point.key === selectedPoint.key,
    );
    if (matchedSeries && matchedPoint) {
      activeSeries = matchedSeries;
      activePoint = matchedPoint;
    }
  }

  const readoutDate =
    activePoint && (period === "year" ? activePoint.fullLabel : activePoint.label);
  const readoutText =
    activeSeries && activePoint
      ? `${readoutDate} · ${activeSeries.label}: ${money(activePoint.amount)}`
      : "";

  const viewWidth = 340;
  const viewHeight = 176;
  const padL = 64;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = viewWidth - padL - padR;
  const plotH = viewHeight - padT - padB;
  const plotBottom = padT + plotH;

  const yMax = niceCeiling(maxAmount);
  const yTicks = [0, Math.round(yMax / 2), yMax];
  const xTickIndices = sampleTickIndices(buckets.length, 5);
  const hitHalfW =
    buckets.length > 1
      ? Math.max(10, Math.min(22, plotW / (buckets.length - 1) / 2))
      : 24;
  const flatPoints = series.flatMap((entry) =>
    entry.points.map((point) => ({
      refKey: `${entry.id}-${point.key}`,
      seriesId: entry.id,
      key: point.key,
    })),
  );

  function handlePointKeyDown(
    event: KeyboardEvent<SVGGElement>,
    refKey: string,
    selectThisPoint: () => void,
  ) {
    const currentIndex = flatPoints.findIndex((item) => item.refKey === refKey);
    if (currentIndex !== -1) {
      let nextIndex: number | null = null;
      if (event.key === "ArrowRight") nextIndex = Math.min(flatPoints.length - 1, currentIndex + 1);
      else if (event.key === "ArrowLeft") nextIndex = Math.max(0, currentIndex - 1);
      else if (event.key === "Home") nextIndex = 0;
      else if (event.key === "End") nextIndex = flatPoints.length - 1;

      if (nextIndex !== null) {
        event.preventDefault();
        const target = flatPoints[nextIndex];
        setSelectedPoint({ seriesId: target.seriesId, key: target.key });
        pointRefs.current.get(target.refKey)?.focus();
        return;
      }
    }
    activatePointOnKey(event, selectThisPoint);
  }

  const xFor = (bucketIndex: number) =>
    buckets.length <= 1
      ? padL + plotW / 2
      : padL + (bucketIndex / (buckets.length - 1)) * plotW;

  const yFor = (amount: number) =>
    plotBottom - (Math.max(0, amount) / yMax) * plotH;

  const showLegend = series.length > 1 || (selectedCategories.length > 0 && series.length > 0);
  const emptyText =
    kindFilter === "income"
      ? "Sem entradas neste período para exibir a evolução."
      : kindFilter === "expense"
        ? "Sem gastos neste período para exibir a evolução."
        : "Sem lançamentos neste período para exibir a evolução.";
  const chartAriaLabel =
    kindFilter === "income"
      ? "Gráfico de evolução das entradas no período"
      : kindFilter === "expense"
        ? "Gráfico de evolução dos gastos no período"
        : "Gráfico de evolução dos lançamentos no período";

  return (
    <section className="evolution-card" aria-labelledby={titleId}>
      <div className="dashboard-card-heading evolution-heading">
        <h2 id={titleId}>Evolução no período</h2>
        {hasData && (
          <p className="evolution-readout" aria-live="polite">
            {readoutText}
          </p>
        )}
      </div>

      {!hasData ? (
        <p className="evolution-empty">
          {emptyText}
        </p>
      ) : (
        <div className="evolution-chart">
          <svg
            viewBox={`0 0 ${viewWidth} ${viewHeight}`}
            className="evolution-svg"
            role="group"
            aria-label={chartAriaLabel}
          >
            {yTicks.map((tickValue) => {
              const y = yFor(tickValue);
              return (
                <g key={tickValue} aria-hidden="true">
                  <line
                    x1={padL}
                    y1={y}
                    x2={viewWidth - padR}
                    y2={y}
                    className={
                      tickValue === 0 ? "evolution-grid evolution-grid-base" : "evolution-grid"
                    }
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    fontSize="13"
                    textAnchor="end"
                    className="evolution-axis-label"
                  >
                    {formatAxisMoney(tickValue)}
                  </text>
                </g>
              );
            })}

            {xTickIndices.map((bucketIndex) => {
              const bucket = buckets[bucketIndex];
              const anchor =
                buckets.length <= 1
                  ? "middle"
                  : bucketIndex === 0
                    ? "start"
                    : bucketIndex === buckets.length - 1
                      ? "end"
                      : "middle";
              return (
                <text
                  key={bucket.key}
                  x={xFor(bucketIndex)}
                  y={viewHeight - 8}
                  fontSize="13"
                  textAnchor={anchor}
                  className="evolution-axis-label"
                  aria-hidden="true"
                >
                  {bucket.label}
                </text>
              );
            })}

            {series.map((entry, seriesIndex) => {
              const dash =
                series.length > 1
                  ? seriesDashPatterns[seriesIndex % seriesDashPatterns.length]
                  : undefined;
              const polylinePoints =
                entry.points.length >= 2
                  ? entry.points
                      .map(
                        (point) =>
                          `${xFor(point.bucketIndex).toFixed(1)},${yFor(point.amount).toFixed(1)}`,
                      )
                      .join(" ")
                  : "";

              return (
                <g key={entry.id} className="evolution-series" data-tone={entry.tone}>
                  {polylinePoints && (
                    <polyline
                      className="evolution-line"
                      points={polylinePoints}
                      strokeDasharray={dash}
                    />
                  )}
                  {entry.points.map((point) => {
                    const cx = xFor(point.bucketIndex);
                    const cy = yFor(point.amount);
                    const refKey = `${entry.id}-${point.key}`;
                    const isActive =
                      activeSeries?.id === entry.id && activePoint?.key === point.key;
                    const selectThisPoint = () =>
                      setSelectedPoint({ seriesId: entry.id, key: point.key });

                    return (
                      <g
                        key={refKey}
                        ref={(node) => {
                          if (node) pointRefs.current.set(refKey, node);
                          else pointRefs.current.delete(refKey);
                        }}
                        role="button"
                        tabIndex={isActive ? 0 : -1}
                        className="evolution-point"
                        data-tone={entry.tone}
                        data-active={isActive ? "true" : undefined}
                        aria-label={`${entry.label}, ${point.fullLabel}: ${money(point.amount)}`}
                        aria-pressed={isActive}
                        onClick={selectThisPoint}
                        onFocus={selectThisPoint}
                        onKeyDown={(event) =>
                          handlePointKeyDown(event, refKey, selectThisPoint)
                        }
                      >
                        <rect
                          x={cx - hitHalfW}
                          y={padT}
                          width={hitHalfW * 2}
                          height={plotH}
                          className="evolution-point-hit"
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isActive ? 5.5 : 4}
                          className="evolution-point-dot"
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>

          {showLegend && (
            <ul className="evolution-legend" aria-label="Séries exibidas no gráfico">
              {series.map((entry, seriesIndex) => {
                const dash =
                  series.length > 1
                    ? seriesDashPatterns[seriesIndex % seriesDashPatterns.length]
                    : undefined;
                const canToggle = Boolean(
                  onSelectCategory &&
                    entry.id !== "__other__" &&
                    entry.id !== "expense" &&
                    entry.id !== "income" &&
                    entry.id !== "total",
                );
                const content = (
                  <>
                    <CategoryDot tone={entry.tone} />
                    {series.length > 1 && (
                      <svg
                        viewBox="0 0 20 6"
                        width="20"
                        height="6"
                        aria-hidden="true"
                        className="evolution-legend-swatch"
                        data-tone={entry.tone}
                      >
                        <line x1="0" y1="3" x2="20" y2="3" strokeDasharray={dash} />
                      </svg>
                    )}
                    <span>{entry.label}</span>
                  </>
                );
                return (
                  <li key={entry.id}>
                    {canToggle ? (
                      <button
                        type="button"
                        className="evolution-legend-chip"
                        aria-pressed="true"
                        onClick={() => onSelectCategory?.(entry.id)}
                      >
                        {content}
                      </button>
                    ) : (
                      <span className="evolution-legend-chip">{content}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
