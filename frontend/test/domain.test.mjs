import test from "node:test";
import assert from "node:assert/strict";
import {
  categoryTone,
  cents,
  detectPaymentMethod,
  entryKind,
  evolutionSeries,
  filterHistoryExpenses,
  localDate,
  movePeriod,
  normalizeSearch,
  paymentMethodLabel,
  periodRows,
  periodSummary,
  sampleTickIndices,
  signedMoney,
  splitInstallments,
  topCategoryGroups,
  totals,
} from "../src/domain.ts";
import { encodeWav } from "../src/wav.ts";
import { HttpError } from "../src/api.ts";
import {
  CATEGORY_ICON_IDS,
  categoryIconLabel,
  fallbackCategoryIcon,
  normalizeCategoryIcon,
  resolveCategoryIcon,
} from "../src/categoryIcons.ts";

test("aviso de excesso de solicitações preserva a mensagem do limite de voz", () => {
  const auth = new HttpError(429, "auth-rate-limited");
  assert.equal(auth.authRateLimited, true);
  assert.equal(auth.message, "Muitas solicitações. Aguarde e tente novamente.");
  const voice = new HttpError(429, null);
  assert.equal(voice.authRateLimited, false);
  assert.equal(voice.message, "O limite de voz foi atingido. Você pode digitar o gasto.");
});

test("códigos de categoria pessoal e pagamento mapeiam mensagens específicas", () => {
  assert.equal(new HttpError(409, "category-already-exists").message, "Essa categoria pessoal já existe.");
  assert.equal(new HttpError(409, "category-in-use").message, "Não é possível excluir uma categoria pessoal que possui gastos.");
  assert.equal(new HttpError(400, "category-not-found").message, "Selecione uma categoria pessoal cadastrada.");
  assert.equal(
    new HttpError(400, "invalid-category-icon").message,
    "Selecione um ícone válido para a categoria.",
  );
  assert.equal(
    new HttpError(400, "installments-require-credit").message,
    "O parcelamento está disponível apenas para pagamentos no crédito.",
  );
  assert.equal(
    new HttpError(409, "expense-already-installment").message,
    "Este gasto já faz parte de um parcelamento.",
  );
  assert.equal(
    new HttpError(400, "payment-method-required").message,
    "Selecione a forma de pagamento para este gasto.",
  );
  assert.equal(
    new HttpError(400, "income-cannot-be-installment").message,
    "Entradas não podem ser parceladas.",
  );
});

test("valores em centavos sem arredondar centavos extras", () => {
  assert.equal(cents("42,90"), 4290);
  assert.equal(cents("0,01"), 1);
  assert.equal(cents("21.2"), 2120);
  assert.equal(cents("1.234,56"), 123456);
  assert.equal(cents(" R$\u00a01.234,56 "), 123456);
  assert.equal(cents("1.234"), 123400);
  assert.equal(cents("999.999.999,99"), 99999999999);
  for (const input of [
    "0", "-4", "3,004", "NaN", "", "1e4",
    "12.34,56", "1,234.56", "1.234,567", "1.000.000.000,00",
  ])
    assert.equal(cents(input), null);
});

test("datas locais e totais por categoria respeitam o mês", () => {
  assert.equal(localDate(new Date(2026, 0, 1, 23, 59)), "2026-01-01");
  const entries = [
    {
      description: "Pão",
      amount: 150,
      date: "2026-03-01",
      category: "Mercado",
    },
    {
      description: "Leite",
      amount: 390,
      date: "2026-03-04",
      category: "Mercado",
    },
    { description: "Chá", amount: 500, date: "2026-03-02", category: "Outros" },
    {
      description: "Maçã",
      amount: 280,
      date: "2026-04-01",
      category: "Mercado",
    },
  ];
  const rows = periodRows(entries, "month", "2026-03-15");
  assert.deepEqual(
    rows.map((x) => x.description),
    ["Leite", "Chá", "Pão"],
  );
  assert.deepEqual(totals(rows), [
    ["Mercado", 540],
    ["Outros", 500],
  ]);
});

test("períodos incluem suas extremidades e semanas começam na segunda", () => {
  const dates = ["2025-12-28", "2025-12-29", "2026-01-01", "2026-01-04", "2026-01-05"];
  const entries = dates.map((date) => ({ date }));
  const matchingDates = (period) =>
    periodRows(entries, period, "2026-01-01").map(({ date }) => date);

  assert.deepEqual(matchingDates("day"), ["2026-01-01"]);
  assert.deepEqual(matchingDates("week"), ["2026-01-04", "2026-01-01", "2025-12-29"]);
  assert.deepEqual(matchingDates("year"), ["2026-01-05", "2026-01-04", "2026-01-01"]);
  assert.equal(movePeriod("week", "2026-01-04", 1), "2026-01-05");
  assert.equal(movePeriod("month", "2026-01-31", 1), "2026-02-01");
  assert.equal(movePeriod("day", "2024-02-29", -1), "2024-02-28");
  assert.equal(movePeriod("year", "2024-02-29", 1), "2025-01-01");
  assert.equal(movePeriod("month", "9999-12-01", 1), "9999-12-01");
  assert.equal(movePeriod("day", "0001-01-01", -1), "0001-01-01");
  const lastDay = { date: "9999-12-31" };
  assert.deepEqual(periodRows([lastDay], "week", lastDay.date), [lastDay]);
});

test("WAV PCM mono tem duração limitada, taxa e tamanhos corretos", async () => {
  const blob = encodeWav(new Float32Array(48000 * 31).fill(0.5), 48000);
  const bytes = await blob.arrayBuffer();
  const v = new DataView(bytes);
  assert.equal(blob.type, "audio/wav");
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "RIFF");
  assert.equal(v.getUint16(20, true), 1);
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(24, true), 16000);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), 30 * 16000 * 2);
  assert.equal(blob.size, 30 * 16000 * 2 + 44);
  assert.equal(v.getInt16(44, true), 16384);
});

test("splitInstallments divide centavos, preserva resto nas primeiras parcelas e ajusta fim de mês", () => {
  assert.deepEqual(splitInstallments(30000, 3, "2026-03-15"), [
    { number: 1, amount: 10000, date: "2026-03-15" },
    { number: 2, amount: 10000, date: "2026-04-15" },
    { number: 3, amount: 10000, date: "2026-05-15" },
  ]);
  assert.deepEqual(splitInstallments(10000, 3, "2026-01-31"), [
    { number: 1, amount: 3334, date: "2026-01-31" },
    { number: 2, amount: 3333, date: "2026-02-28" },
    { number: 3, amount: 3333, date: "2026-03-31" },
  ]);
  assert.deepEqual(splitInstallments(10001, 3, "2024-01-31"), [
    { number: 1, amount: 3334, date: "2024-01-31" },
    { number: 2, amount: 3334, date: "2024-02-29" },
    { number: 3, amount: 3333, date: "2024-03-31" },
  ]);
  assert.deepEqual(splitInstallments(6000, 3, "2026-12-10"), [
    { number: 1, amount: 2000, date: "2026-12-10" },
    { number: 2, amount: 2000, date: "2027-01-10" },
    { number: 3, amount: 2000, date: "2027-02-10" },
  ]);
  assert.deepEqual(splitInstallments(2, 3, "2026-03-15"), []);
});

test("paymentMethodLabel e detectPaymentMethod reconhecem formas de pagamento sem ambiguidade", () => {
  assert.equal(paymentMethodLabel("pix"), "Pix");
  assert.equal(paymentMethodLabel("credit"), "Crédito");
  assert.equal(paymentMethodLabel("debit"), "Débito");
  assert.equal(paymentMethodLabel("cash"), "Dinheiro");
  assert.equal(paymentMethodLabel(""), "");
  assert.equal(paymentMethodLabel(null), "");
  assert.equal(paymentMethodLabel(undefined), "");

  assert.equal(detectPaymentMethod("Café no pix"), "pix");
  assert.equal(detectPaymentMethod("Compra no CRÉDITO"), "credit");
  assert.equal(detectPaymentMethod("Passagem no debito"), "debit");
  assert.equal(detectPaymentMethod("Pão em espécie"), "cash");
  assert.equal(detectPaymentMethod("Feira no dinheiro em espécie"), "cash");
  assert.equal(detectPaymentMethod("Pixelado"), null);
  assert.equal(detectPaymentMethod("Pix ou crédito"), null);
  assert.equal(detectPaymentMethod("Almoço executivo"), null);
});

test("categoryTone retorna inteiro determinístico entre 0 e 7", () => {
  const samples = ["Alimentação", "Transporte", "Casa", "Saúde", "Lazer", "Educação", "Café", ""];
  for (const name of samples) {
    const tone = categoryTone(name);
    assert.equal(Number.isInteger(tone), true);
    assert.ok(tone >= 0 && tone <= 7);
    assert.equal(categoryTone(name), tone);
  }
});

test("topCategoryGroups preserva até 5 categorias e agrupa excedentes em Outras sem perder valor", () => {
  const small = [
    ["Alimentação", 5000],
    ["Transporte", 2000],
    ["Casa", 1000],
  ];
  assert.deepEqual(topCategoryGroups(small, 5), [
    { key: "Alimentação", label: "Alimentação", amount: 5000, isOther: false, members: ["Alimentação"] },
    { key: "Transporte", label: "Transporte", amount: 2000, isOther: false, members: ["Transporte"] },
    { key: "Casa", label: "Casa", amount: 1000, isOther: false, members: ["Casa"] },
  ]);

  const seven = [
    ["Alimentação", 7000],
    ["Casa", 6000],
    ["Transporte", 5000],
    ["Lazer", 4000],
    ["Saúde", 3000],
    ["Café", 2000],
    ["Oficina", 1000],
  ];
  const grouped = topCategoryGroups(seven, 5);
  assert.equal(grouped.length, 6);
  assert.deepEqual(
    grouped.map((item) => item.label),
    ["Alimentação", "Casa", "Transporte", "Lazer", "Saúde", "Outras"],
  );
  assert.deepEqual(grouped[5], {
    key: "__other__",
    label: "Outras",
    amount: 3000,
    isOther: true,
    members: ["Café", "Oficina"],
  });
  const totalBefore = seven.reduce((sum, [, amount]) => sum + amount, 0);
  const totalAfter = grouped.reduce((sum, item) => sum + item.amount, 0);
  assert.equal(totalAfter, totalBefore);
});

test("sampleTickIndices evita colisão de rótulos e inclui sempre início e fim", () => {
  assert.deepEqual(sampleTickIndices(0), []);
  assert.deepEqual(sampleTickIndices(1), [0]);
  assert.deepEqual(sampleTickIndices(5), [0, 1, 2, 3, 4]);

  for (const count of [15, 30]) {
    const ticks = sampleTickIndices(count, 5);
    assert.ok(ticks.length >= 4 && ticks.length <= 5);
    assert.equal(ticks[0], 0);
    assert.equal(ticks[ticks.length - 1], count - 1);
    for (let i = 1; i < ticks.length; i++) {
      assert.ok(ticks[i] > ticks[i - 1]);
    }
  }
});

test("evolutionSeries gera linha única do total sem zeros artificiais e suporta séries por categoria e período anual", () => {
  const rows = [
    { id: "1", description: "Almoço", amount: 5000, date: "2026-03-01", category: "Alimentação" },
    { id: "2", description: "Jantar", amount: 3000, date: "2026-03-01", category: "Alimentação" },
    { id: "3", description: "Ônibus", amount: 1500, date: "2026-03-05", category: "Transporte" },
    { id: "4", description: "Mercado", amount: 9000, date: "2026-03-18", category: "Alimentação" },
  ];

  const monthlyTotal = evolutionSeries(rows, "month");
  assert.deepEqual(
    monthlyTotal.buckets.map((bucket) => bucket.label),
    ["01/03", "05/03", "18/03"],
  );
  assert.equal(monthlyTotal.series.length, 1);
  assert.equal(monthlyTotal.series[0].id, "total");
  assert.equal(monthlyTotal.series[0].label, "Total");
  assert.deepEqual(
    monthlyTotal.series[0].points.map((pt) => [pt.bucketIndex, pt.amount]),
    [
      [0, 8000],
      [1, 1500],
      [2, 9000],
    ],
  );

  const byCategory = evolutionSeries(rows, "month", ["Alimentação", "Transporte"]);
  assert.equal(byCategory.series.length, 2);
  const food = byCategory.series.find((item) => item.id === "Alimentação");
  const transport = byCategory.series.find((item) => item.id === "Transporte");
  assert.deepEqual(
    food.points.map((pt) => [pt.bucketIndex, pt.amount]),
    [
      [0, 8000],
      [2, 9000],
    ],
  );
  assert.deepEqual(
    transport.points.map((pt) => [pt.bucketIndex, pt.amount]),
    [[1, 1500]],
  );

  const manyCategories = ["A", "B", "C", "D", "E"].map((category, index) => ({
    id: `m-${index}`,
    description: `Gasto ${category}`,
    amount: (5 - index) * 1000,
    date: `2026-03-0${index + 1}`,
    category,
  }));
  const capped = evolutionSeries(manyCategories, "month", ["A", "B", "C", "D", "E"]);
  assert.equal(capped.series.length, 4);
  assert.deepEqual(
    capped.series.map((item) => [item.label, item.tone]),
    [
      ["A", String(categoryTone("A"))],
      ["B", String(categoryTone("B"))],
      ["C", String(categoryTone("C"))],
      ["Outras", "other"],
    ],
  );

  const yearly = evolutionSeries(
    [
      { id: "y1", description: "Jan 1", amount: 1000, date: "2026-01-05", category: "Casa" },
      { id: "y2", description: "Jan 2", amount: 2500, date: "2026-01-20", category: "Casa" },
      { id: "y3", description: "Dez 1", amount: 4000, date: "2026-12-10", category: "Casa" },
    ],
    "year",
  );
  assert.deepEqual(
    yearly.buckets.map((bucket) => [bucket.key, bucket.label, bucket.fullLabel]),
    [
      ["2026-01", "jan", "jan/2026"],
      ["2026-12", "dez", "dez/2026"],
    ],
  );
  assert.deepEqual(
    yearly.series[0].points.map((pt) => [pt.bucketIndex, pt.amount]),
    [
      [0, 3500],
      [1, 4000],
    ],
  );
});

test("catálogo de ícones de categoria tem 30 IDs, rótulos pt-BR e fallback determinístico", () => {
  assert.equal(CATEGORY_ICON_IDS.length, 30);
  assert.equal(new Set(CATEGORY_ICON_IDS).size, 30);
  assert.deepEqual(CATEGORY_ICON_IDS, [
    "utensils", "coffee", "cart", "car", "bus", "fuel", "home", "bolt",
    "wifi", "heart", "pill", "dumbbell", "bag", "shirt", "film", "music",
    "gamepad", "book", "graduation", "plane", "paw", "gift", "baby",
    "wrench", "phone", "laptop", "briefcase", "bank", "receipt", "tag",
  ]);
  for (const id of CATEGORY_ICON_IDS) {
    assert.ok(categoryIconLabel(id).length > 0);
    assert.equal(normalizeCategoryIcon(`  ${id.toUpperCase()}  `), id);
  }
  assert.equal(normalizeCategoryIcon("nao-existe"), null);
  assert.equal(categoryIconLabel("nao-existe"), "Etiqueta geral");

  assert.equal(fallbackCategoryIcon("Café da manhã"), "coffee");
  assert.equal(fallbackCategoryIcon("  SUPERMERCADO  "), "cart");
  assert.equal(fallbackCategoryIcon("Alimentação"), "utensils");
  assert.equal(fallbackCategoryIcon("Combustível"), "fuel");
  assert.equal(fallbackCategoryIcon("Ônibus"), "bus");
  assert.equal(fallbackCategoryIcon("Transporte"), "car");
  assert.equal(fallbackCategoryIcon("Farmácia"), "pill");
  assert.equal(fallbackCategoryIcon("Saúde"), "heart");
  assert.equal(fallbackCategoryIcon("Educação"), "graduation");
  assert.equal(fallbackCategoryIcon("Decoração"), "home");
  assert.equal(fallbackCategoryIcon("Salário"), "briefcase");
  assert.equal(fallbackCategoryIcon("Pagamento"), "briefcase");
  assert.equal(fallbackCategoryIcon("Pró-labore"), "briefcase");
  assert.equal(fallbackCategoryIcon("Reembolso"), "bank");
  assert.equal(fallbackCategoryIcon("Dividendos"), "bank");
  assert.equal(fallbackCategoryIcon("Mesada"), "gift");
  assert.equal(fallbackCategoryIcon("Prêmio"), "gift");
  assert.equal(fallbackCategoryIcon("Categoria Misteriosa"), "tag");
  assert.equal(fallbackCategoryIcon("   "), "tag");

  assert.equal(resolveCategoryIcon("Café", { Café: "plane" }), "plane");
  assert.equal(resolveCategoryIcon("Café", { Café: "invalido" }), "coffee");
  assert.equal(resolveCategoryIcon("Café", undefined), "coffee");
  assert.equal(resolveCategoryIcon("Sem correspondência", {}), "tag");
});

test("filterHistoryExpenses combina múltiplas categorias, pagamento, parcelamento e faixa de valor", () => {
  const rows = [
    { id: "1", description: "Café", amount: 1200, date: "2026-03-15", category: "Café", paymentMethod: "pix" },
    { id: "2", description: "Almoço", amount: 4500, date: "2026-03-14", category: "Alimentação", paymentMethod: "debit" },
    {
      id: "3",
      description: "Notebook",
      amount: 35000,
      date: "2026-03-13",
      category: "Tecnologia",
      paymentMethod: "credit",
      installmentGroup: "g1",
      installmentNumber: 1,
      installmentTotal: 10,
    },
    { id: "4", description: "Mercado", amount: 15000, date: "2026-03-12", category: "Mercado", paymentMethod: "credit" },
    { id: "5", description: "Ônibus", amount: 600, date: "2026-03-11", category: "Transporte", paymentMethod: "cash" },
  ];

  assert.deepEqual(
    filterHistoryExpenses(rows, {}).map((r) => r.id),
    ["1", "2", "3", "4", "5"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { categories: ["Café", "Mercado"] }).map((r) => r.id),
    ["1", "4"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { paymentMethod: "credit" }).map((r) => r.id),
    ["3", "4"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { installmentType: "installment" }).map((r) => r.id),
    ["3"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { installmentType: "single" }).map((r) => r.id),
    ["1", "2", "4", "5"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { minAmount: 1200, maxAmount: 15000 }).map((r) => r.id),
    ["1", "2", "4"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, {
      categories: ["Tecnologia", "Mercado"],
      paymentMethod: "credit",
      installmentType: "single",
      minAmount: 10000,
      maxAmount: 20000,
    }).map((r) => r.id),
    ["4"],
  );
  assert.equal(normalizeSearch("  Alimentação  "), "  alimentacao  ");
  assert.deepEqual(
    filterHistoryExpenses(rows, { search: "onibus" }).map((r) => r.id),
    ["5"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { search: "ALIMENTACAO" }).map((r) => r.id),
    ["2"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { search: "credito" }).map((r) => r.id),
    ["3", "4"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { search: "dinheiro" }).map((r) => r.id),
    ["5"],
  );
  assert.deepEqual(
    filterHistoryExpenses(rows, { search: "  cafe  ", paymentMethod: "pix" }).map((r) => r.id),
    ["1"],
  );
});

test("entryKind, signedMoney e periodSummary lidam com entradas, gastos e registros legados", () => {
  assert.equal(entryKind({}), "expense");
  assert.equal(entryKind({ kind: undefined }), "expense");
  assert.equal(entryKind({ kind: "expense" }), "expense");
  assert.equal(entryKind({ kind: "income" }), "income");

  const norm = (value) => value.replace(/\s/g, " ");
  assert.equal(norm(signedMoney(0)), "R$ 0,00");
  assert.equal(norm(signedMoney(-0)), "R$ 0,00");
  assert.equal(norm(signedMoney(0, true)), "R$ 0,00");
  assert.equal(norm(signedMoney(15050)), "R$ 150,50");
  assert.equal(norm(signedMoney(15050, true)), "+R$ 150,50");
  assert.equal(norm(signedMoney(-4290)), "-R$ 42,90");
  assert.equal(norm(signedMoney(-4290, true)), "-R$ 42,90");

  const summary = periodSummary([
    { id: "1", description: "Salário", amount: 500000, date: "2026-03-01", category: "Renda", kind: "income" },
    { id: "2", description: "Freela", amount: 120000, date: "2026-03-10", category: "Renda", kind: "income", paymentMethod: "pix" },
    { id: "3", description: "Aluguel", amount: 220000, date: "2026-03-05", category: "Casa", kind: "expense", paymentMethod: "pix" },
    { id: "4", description: "Legado sem kind", amount: 30000, date: "2026-03-08", category: "Mercado", paymentMethod: "debit" },
  ]);
  assert.deepEqual(summary, {
    incomeTotal: 620000,
    expenseTotal: 250000,
    balance: 370000,
    incomeCount: 2,
    expenseCount: 2,
  });

  const negative = periodSummary([
    { id: "1", description: "Reembolso", amount: 5000, date: "2026-03-01", category: "Outros", kind: "income" },
    { id: "2", description: "Compra", amount: 12000, date: "2026-03-02", category: "Casa", kind: "expense" },
  ]);
  assert.equal(negative.balance, -7000);
});

test("filterHistoryExpenses e evolutionSeries respeitam kindFilter com gastos e entradas", () => {
  const rows = [
    { id: "e1", description: "Almoço", amount: 4000, date: "2026-03-01", category: "Alimentação", paymentMethod: "pix" },
    { id: "i1", description: "Salário", amount: 300000, date: "2026-03-01", category: "Renda", kind: "income", paymentMethod: null },
    { id: "e2", description: "Mercado", amount: 18000, date: "2026-03-05", category: "Mercado", kind: "expense", paymentMethod: "credit" },
    { id: "i2", description: "Freelance", amount: 85000, date: "2026-03-10", category: "Renda", kind: "income", paymentMethod: "pix" },
  ];

  assert.deepEqual(filterHistoryExpenses(rows, { kind: "all" }).map((r) => r.id), ["e1", "i1", "e2", "i2"]);
  assert.deepEqual(filterHistoryExpenses(rows, { kind: "expense" }).map((r) => r.id), ["e1", "e2"]);
  assert.deepEqual(filterHistoryExpenses(rows, { kind: "income" }).map((r) => r.id), ["i1", "i2"]);
  assert.deepEqual(
    filterHistoryExpenses(rows, { kind: "income", paymentMethod: "pix" }).map((r) => r.id),
    ["i2"],
  );

  const both = evolutionSeries(rows, "month", [], "all");
  assert.equal(both.series.length, 2);
  assert.deepEqual(
    both.series.map((s) => ({ id: s.id, label: s.label, tone: s.tone })),
    [
      { id: "expense", label: "Gastos", tone: "1" },
      { id: "income", label: "Entradas", tone: "0" },
    ],
  );
  assert.deepEqual(both.series[0].points.map((p) => [p.key, p.amount]), [
    ["2026-03-01", 4000],
    ["2026-03-05", 18000],
  ]);
  assert.deepEqual(both.series[1].points.map((p) => [p.key, p.amount]), [
    ["2026-03-01", 300000],
    ["2026-03-10", 85000],
  ]);
  assert.equal(both.maxAmount, 300000);

  const onlyExpense = evolutionSeries(rows, "month", [], "expense");
  assert.equal(onlyExpense.series.length, 1);
  assert.equal(onlyExpense.series[0].id, "expense");
  assert.equal(onlyExpense.series[0].label, "Gastos");
  assert.equal(onlyExpense.series[0].tone, "1");

  const onlyIncome = evolutionSeries(rows, "month", [], "income");
  assert.equal(onlyIncome.series.length, 1);
  assert.equal(onlyIncome.series[0].id, "income");
  assert.equal(onlyIncome.series[0].label, "Entradas");
  assert.equal(onlyIncome.series[0].tone, "0");

  const incomeOnlyRows = evolutionSeries(rows.filter((r) => r.kind === "income"), "month", [], "all");
  assert.equal(incomeOnlyRows.series.length, 1);
  assert.equal(incomeOnlyRows.series[0].id, "income");
  assert.equal(incomeOnlyRows.series[0].label, "Entradas");
  assert.equal(incomeOnlyRows.series[0].tone, "0");
});
