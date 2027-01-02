export type PaymentMethod = "pix" | "credit" | "debit" | "cash";

export const paymentMethods: readonly { value: PaymentMethod; label: string }[] = [
  { value: "pix", label: "Pix" },
  { value: "credit", label: "Crédito" },
  { value: "debit", label: "Débito" },
  { value: "cash", label: "Dinheiro" },
];

export function paymentMethodLabel(method: PaymentMethod | "" | null | undefined): string {
  return paymentMethods.find((entry) => entry.value === method)?.label ?? "";
}

const paymentMethodPatterns: readonly { method: PaymentMethod; pattern: RegExp }[] = [
  { method: "pix", pattern: /\bpix\b/ },
  { method: "credit", pattern: /\bcredito\b/ },
  { method: "debit", pattern: /\bdebito\b/ },
  { method: "cash", pattern: /\b(?:dinheiro|especie)\b/ },
];

export function detectPaymentMethod(text: string): PaymentMethod | null {
  const normalized = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  const matches = paymentMethodPatterns.filter(({ pattern }) => pattern.test(normalized));
  return matches.length === 1 ? matches[0].method : null;
}

export type EntryKind = "expense" | "income";

export type Expense = {
  id: string;
  description: string;
  amount: number;
  date: string;
  category: string;
  kind?: EntryKind;
  paymentMethod?: PaymentMethod | null;
  installmentGroup?: string | null;
  installmentNumber?: number | null;
  installmentTotal?: number | null;
};
export function entryKind(row: Pick<Expense, "kind">): EntryKind {
  return row.kind === "income" ? "income" : "expense";
}
export type Draft = {
  description: string | null;
  amount: number | null;
  date: string | null;
  category: string | null;
  kind?: EntryKind | null;
  paymentMethod?: PaymentMethod | null;
  installments?: number | null;
};
export type Snapshot = {
  expenses: Expense[];
  categories: string[];
  categoryIcons?: Record<string, string>;
  syncedAt: string;
};
export const money = (amount: number) =>
  (amount / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

export function signedMoney(amount: number, showPlus = false): string {
  if (amount < 0) return `-${money(Math.abs(amount))}`;
  if (amount > 0 && showPlus) return `+${money(amount)}`;
  return money(amount === 0 ? 0 : amount);
}

export type PeriodSummary = {
  incomeTotal: number;
  expenseTotal: number;
  balance: number;
  incomeCount: number;
  expenseCount: number;
};

export function periodSummary(rows: Expense[]): PeriodSummary {
  let incomeTotal = 0;
  let expenseTotal = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  for (const row of rows) {
    if (entryKind(row) === "income") {
      incomeTotal += row.amount;
      incomeCount += 1;
    } else {
      expenseTotal += row.amount;
      expenseCount += 1;
    }
  }
  return {
    incomeTotal,
    expenseTotal,
    balance: incomeTotal - expenseTotal,
    incomeCount,
    expenseCount,
  };
}

export function cents(value: string): number | null {
  const amount = value.trim().replace(/^R\$\s*/, "");
  const parts =
    /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(amount) ??
    /^(\d{1,3}(?:\.\d{3}){1,2})(?:,(\d{1,2}))?$/.exec(amount);
  if (!parts) return null;
  const result =
    Number(parts[1].replace(/\./g, "")) * 100 +
    Number((parts[2] || "").padEnd(2, "0"));
  return result > 0 && Number.isSafeInteger(result) ? result : null;
}

export function localDate(d = new Date()) {
  return [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export type Period = "day" | "week" | "month" | "year";

function periodStart(period: Period, date: string) {
  const start = new Date(date + "T12:00:00");
  if (period === "year") start.setMonth(0, 1);
  if (period === "month") start.setDate(1);
  if (period === "week")
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function shiftPeriod(start: Date, period: Period, step: number) {
  const date = new Date(start);
  if (period === "year") date.setFullYear(date.getFullYear() + step);
  else if (period === "month") date.setMonth(date.getMonth() + step);
  else date.setDate(date.getDate() + step * (period === "week" ? 7 : 1));
  return date;
}

export function movePeriod(period: Period, date: string, step: number) {
  const next = shiftPeriod(periodStart(period, date), period, step);
  return next.getFullYear() < 1 || next.getFullYear() > 9999
    ? date
    : localDate(next);
}

export function periodBounds(period: Period, date: string) {
  const start = periodStart(period, date);
  const end = shiftPeriod(start, period, 1);
  end.setDate(end.getDate() - 1);
  if (end.getFullYear() > 9999) end.setFullYear(9999, 11, 31);
  return { start, end };
}

export function periodRows(expenses: Expense[], period: Period, date: string) {
  const { start, end } = periodBounds(period, date);
  const from = localDate(start);
  const through = localDate(end);
  return expenses
    .filter((row) => row.date >= from && row.date <= through)
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        a.description.localeCompare(b.description, "pt-BR"),
    );
}

export function totals(rows: Expense[]) {
  const groups = new Map<string, number>();
  for (const row of rows)
    groups.set(row.category, (groups.get(row.category) || 0) + row.amount);
  return [...groups].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"),
  );
}

export function normalizeSearch(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export type HistoryFilters = {
  search?: string;
  categories?: string[];
  kind?: EntryKind | "all";
  paymentMethod?: PaymentMethod | "all";
  installmentType?: "all" | "single" | "installment";
  minAmount?: number | null;
  maxAmount?: number | null;
};

export function filterHistoryExpenses(
  rows: Expense[],
  filters: HistoryFilters,
): Expense[] {
  const query = filters.search ? normalizeSearch(filters.search.trim()) : "";
  const selectedCategories =
    filters.categories && filters.categories.length > 0
      ? new Set(filters.categories)
      : null;
  const kindFilter = filters.kind && filters.kind !== "all" ? filters.kind : null;
  const payment =
    filters.paymentMethod && filters.paymentMethod !== "all"
      ? filters.paymentMethod
      : null;
  const installmentType = filters.installmentType ?? "all";
  const min =
    typeof filters.minAmount === "number" && Number.isFinite(filters.minAmount)
      ? filters.minAmount
      : null;
  const max =
    typeof filters.maxAmount === "number" && Number.isFinite(filters.maxAmount)
      ? filters.maxAmount
      : null;

  return rows.filter((row) => {
    if (
      query &&
      ![row.description, row.category, paymentMethodLabel(row.paymentMethod)].some((text) =>
        normalizeSearch(text).includes(query),
      )
    ) {
      return false;
    }
    if (kindFilter && entryKind(row) !== kindFilter) return false;
    if (selectedCategories && !selectedCategories.has(row.category)) return false;
    if (payment && row.paymentMethod !== payment) return false;
    const isInstallment = Boolean(
      row.installmentGroup || (row.installmentTotal && row.installmentTotal > 1),
    );
    if (installmentType === "single" && isInstallment) return false;
    if (installmentType === "installment" && !isInstallment) return false;
    if (min !== null && row.amount < min) return false;
    if (max !== null && row.amount > max) return false;
    return true;
  });
}

export function categoryTone(category: string): number {
  let hash = 2166136261;
  for (const letter of category) {
    hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619);
  }
  return (hash >>> 0) % 8;
}

export type CategoryGroupSlice = {
  key: string;
  label: string;
  amount: number;
  isOther: boolean;
  members: string[];
};

export function topCategoryGroups(
  groups: [string, number][],
  limit = 5,
): CategoryGroupSlice[] {
  const sorted = [...groups].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"),
  );
  if (sorted.length <= limit) {
    return sorted.map(([name, amount]) => ({
      key: name,
      label: name,
      amount,
      isOther: false,
      members: [name],
    }));
  }
  const head = sorted.slice(0, limit).map(([name, amount]) => ({
    key: name,
    label: name,
    amount,
    isOther: false,
    members: [name],
  }));
  const tail = sorted.slice(limit);
  return [
    ...head,
    {
      key: "__other__",
      label: "Outras",
      amount: tail.reduce((sum, [, value]) => sum + value, 0),
      isOther: true,
      members: tail.map(([name]) => name),
    },
  ];
}

export function sampleTickIndices(count: number, maxTicks = 5): number[] {
  if (count <= 0) return [];
  if (count <= maxTicks) {
    return Array.from({ length: count }, (_, index) => index);
  }
  const target = Math.max(2, Math.floor(maxTicks));
  const indices: number[] = [];
  for (let i = 0; i < target; i++) {
    const idx = Math.round((i * (count - 1)) / (target - 1));
    if (indices[indices.length - 1] !== idx) indices.push(idx);
  }
  return indices;
}

const shortMonthsPt = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

export type EvolutionBucket = {
  key: string;
  label: string;
  fullLabel: string;
};

export type EvolutionPoint = {
  bucketIndex: number;
  key: string;
  label: string;
  fullLabel: string;
  amount: number;
};

export type EvolutionSeriesItem = {
  id: string;
  label: string;
  tone: string;
  points: EvolutionPoint[];
};

export type EvolutionData = {
  buckets: EvolutionBucket[];
  series: EvolutionSeriesItem[];
  maxAmount: number;
};

function bucketFromDate(date: string, period: Period): EvolutionBucket {
  if (period === "year") {
    const key = date.slice(0, 7);
    const year = key.slice(0, 4);
    const monthIndex = Number(key.slice(5, 7)) - 1;
    const label = shortMonthsPt[monthIndex] ?? key.slice(5, 7);
    return { key, label, fullLabel: `${label}/${year}` };
  }
  const key = date.slice(0, 10);
  const year = key.slice(0, 4);
  const month = key.slice(5, 7);
  const day = key.slice(8, 10);
  return { key, label: `${day}/${month}`, fullLabel: `${day}/${month}/${year}` };
}

export function evolutionSeries(
  rows: Expense[],
  period: Period,
  selectedCategories: string[] = [],
  kindFilter: EntryKind | "all" = "all",
): EvolutionData {
  const hasFilter = selectedCategories.length > 0;
  const selectedSet = hasFilter ? new Set(selectedCategories) : null;
  const relevantRows = rows.filter((row) => {
    if (row.amount <= 0) return false;
    if (kindFilter !== "all" && entryKind(row) !== kindFilter) return false;
    if (selectedSet && !selectedSet.has(row.category)) return false;
    return true;
  });

  if (relevantRows.length === 0) {
    return { buckets: [], series: [], maxAmount: 0 };
  }

  const bucketMap = new Map<string, EvolutionBucket>();
  for (const row of relevantRows) {
    const bucket = bucketFromDate(row.date, period);
    if (!bucketMap.has(bucket.key)) bucketMap.set(bucket.key, bucket);
  }
  const buckets = [...bucketMap.values()].sort((a, b) => a.key.localeCompare(b.key));
  const bucketIndexByKey = new Map(buckets.map((bucket, index) => [bucket.key, index]));

  if (!hasFilter) {
    const expenseByKey = new Map<string, number>();
    const incomeByKey = new Map<string, number>();
    for (const row of relevantRows) {
      const key = period === "year" ? row.date.slice(0, 7) : row.date.slice(0, 10);
      if (entryKind(row) === "income") {
        incomeByKey.set(key, (incomeByKey.get(key) ?? 0) + row.amount);
      } else {
        expenseByKey.set(key, (expenseByKey.get(key) ?? 0) + row.amount);
      }
    }
    const buildPoints = (totalsByKey: Map<string, number>) => {
      const points: EvolutionPoint[] = [];
      let localMax = 0;
      for (const bucket of buckets) {
        const amount = totalsByKey.get(bucket.key) ?? 0;
        if (amount > 0) {
          if (amount > localMax) localMax = amount;
          points.push({
            bucketIndex: bucketIndexByKey.get(bucket.key)!,
            key: bucket.key,
            label: bucket.label,
            fullLabel: bucket.fullLabel,
            amount,
          });
        }
      }
      return { points, localMax };
    };
    const expenseBuilt = buildPoints(expenseByKey);
    const incomeBuilt = buildPoints(incomeByKey);
    const hasExpense = expenseBuilt.points.length > 0;
    const hasIncome = incomeBuilt.points.length > 0;

    if (kindFilter === "all" && hasExpense && hasIncome) {
      return {
        buckets,
        series: [
          { id: "expense", label: "Gastos", tone: "1", points: expenseBuilt.points },
          { id: "income", label: "Entradas", tone: "0", points: incomeBuilt.points },
        ],
        maxAmount: Math.max(expenseBuilt.localMax, incomeBuilt.localMax),
      };
    }

    if (kindFilter === "income" || (kindFilter === "all" && hasIncome && !hasExpense)) {
      return {
        buckets,
        series: [{ id: "income", label: "Entradas", tone: "0", points: incomeBuilt.points }],
        maxAmount: incomeBuilt.localMax,
      };
    }

    if (kindFilter === "expense") {
      return {
        buckets,
        series: [{ id: "expense", label: "Gastos", tone: "1", points: expenseBuilt.points }],
        maxAmount: expenseBuilt.localMax,
      };
    }

    return {
      buckets,
      series: [{ id: "total", label: "Total", tone: "1", points: expenseBuilt.points }],
      maxAmount: expenseBuilt.localMax,
    };
  }

  const totalsByCategory = new Map<string, number>();
  const perCategoryBucket = new Map<string, Map<string, number>>();
  for (const row of relevantRows) {
    totalsByCategory.set(row.category, (totalsByCategory.get(row.category) ?? 0) + row.amount);
    const key = period === "year" ? row.date.slice(0, 7) : row.date.slice(0, 10);
    let categoryBuckets = perCategoryBucket.get(row.category);
    if (!categoryBuckets) {
      categoryBuckets = new Map<string, number>();
      perCategoryBucket.set(row.category, categoryBuckets);
    }
    categoryBuckets.set(key, (categoryBuckets.get(key) ?? 0) + row.amount);
  }

  const ranked = [...totalsByCategory.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"),
  );

  const seriesSpecs: { id: string; label: string; tone: string; members: string[] }[] =
    ranked.length <= 4
      ? ranked.map(([name]) => ({
          id: name,
          label: name,
          tone: String(categoryTone(name)),
          members: [name],
        }))
      : [
          ...ranked.slice(0, 3).map(([name]) => ({
            id: name,
            label: name,
            tone: String(categoryTone(name)),
            members: [name],
          })),
          {
            id: "__other__",
            label: "Outras",
            tone: "other",
            members: ranked.slice(3).map(([name]) => name),
          },
        ];

  let maxAmount = 0;
  const series: EvolutionSeriesItem[] = seriesSpecs.map((spec) => {
    const points: EvolutionPoint[] = [];
    for (const bucket of buckets) {
      let amount = 0;
      for (const member of spec.members) {
        amount += perCategoryBucket.get(member)?.get(bucket.key) ?? 0;
      }
      if (amount > 0) {
        if (amount > maxAmount) maxAmount = amount;
        points.push({
          bucketIndex: bucketIndexByKey.get(bucket.key)!,
          key: bucket.key,
          label: bucket.label,
          fullLabel: bucket.fullLabel,
          amount,
        });
      }
    }
    return {
      id: spec.id,
      label: spec.label,
      tone: spec.tone,
      points,
    };
  });

  return { buckets, series, maxAmount };
}

function daysInMonth(year: number, month: number) {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

export function splitInstallments(
  totalCents: number,
  installments: number,
  firstDate: string,
): { number: number; amount: number; date: string }[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(firstDate);
  if (
    !match ||
    !Number.isInteger(installments) ||
    installments < 1 ||
    !Number.isInteger(totalCents) ||
    totalCents < installments
  ) {
    return [];
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const base = Math.floor(totalCents / installments);
  const remainder = totalCents % installments;
  const result: { number: number; amount: number; date: string }[] = [];
  for (let i = 0; i < installments; i++) {
    const totalMonths = year * 12 + (month - 1) + i;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (totalMonths % 12) + 1;
    const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
    result.push({
      number: i + 1,
      amount: base + (i < remainder ? 1 : 0),
      date: [
        String(targetYear).padStart(4, "0"),
        String(targetMonth).padStart(2, "0"),
        String(targetDay).padStart(2, "0"),
      ].join("-"),
    });
  }
  return result;
}
