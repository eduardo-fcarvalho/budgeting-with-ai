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

export type Expense = {
  id: string;
  description: string;
  amount: number;
  date: string;
  category: string;
  paymentMethod?: PaymentMethod | null;
  installmentGroup?: string | null;
  installmentNumber?: number | null;
  installmentTotal?: number | null;
};
export type Draft = {
  description: string | null;
  amount: number | null;
  date: string | null;
  category: string | null;
  paymentMethod?: PaymentMethod | null;
  installments?: number | null;
};
export type Snapshot = {
  expenses: Expense[];
  categories: string[];
  syncedAt: string;
};
export const money = (amount: number) =>
  (amount / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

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
