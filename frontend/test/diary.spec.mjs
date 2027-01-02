import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const profiles = new Map();
const accountCategories = new Map();
const accountCategoryIcons = new Map();
const readFailures = new Map();

const MOCK_CATEGORY_ICONS = new Set([
  "utensils", "coffee", "cart", "car", "bus", "fuel", "home", "bolt",
  "wifi", "heart", "pill", "dumbbell", "bag", "shirt", "film", "music",
  "gamepad", "book", "graduation", "plane", "paw", "gift", "baby",
  "wrench", "phone", "laptop", "briefcase", "bank", "receipt", "tag",
]);

function mockFallbackIcon(name) {
  const normalized = String(name ?? "")
    .trim()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
  const rules = [
    ["coffee", ["cafe", "padaria", "cafeteria"]],
    ["cart", ["mercado", "supermercado", "feira"]],
    ["utensils", ["restaurante", "alimentacao", "comida", "almoco"]],
    ["fuel", ["combustivel", "gasolina"]],
    ["bus", ["onibus", "metro"]],
    ["car", ["transporte", "uber", "carro"]],
    ["pill", ["farmacia", "remedio"]],
    ["dumbbell", ["academia", "esporte"]],
    ["heart", ["saude", "medico"]],
    ["wifi", ["internet", "wifi"]],
    ["bolt", ["energia", "luz"]],
    ["home", ["casa", "moradia", "decoracao"]],
    ["shirt", ["roupa", "calcado"]],
    ["paw", ["pet", "cachorro", "gato"]],
    ["baby", ["filho", "bebe"]],
    ["graduation", ["educacao", "curso"]],
    ["book", ["livro", "leitura"]],
    ["plane", ["viagem", "hotel"]],
    ["gamepad", ["jogo", "game"]],
    ["music", ["musica", "spotify"]],
    ["film", ["lazer", "cinema"]],
    ["gift", ["presente", "festa"]],
    ["wrench", ["manutencao", "oficina"]],
    ["phone", ["celular", "telefone"]],
    ["laptop", ["tecnologia", "software"]],
    ["briefcase", ["trabalho", "escritorio"]],
    ["bank", ["financa", "banco"]],
    ["bag", ["compra", "loja"]],
    ["receipt", ["conta", "boleto"]],
  ];
  for (const [icon, keywords] of rules) {
    if (keywords.some((keyword) => normalized.includes(keyword))) return icon;
  }
  return "tag";
}

function resolveMockIcon(owner, name) {
  return accountCategoryIcons.get(owner)?.get(name) ?? mockFallbackIcon(name);
}
const validInvites = new Set();
const loginPassword = "somente-teste";
const authRateLimitHeaders = {
  "Cache-Control": "no-store",
  "Retry-After": "60",
  "X-Budgeting-Error": "auth-rate-limited",
};
let account = null;
let voiceEnabled = true;
let lastInviteRedeem = null;
let server;
let url;
let shellRevision = "";
test.beforeAll(async () => {
  // Fictitious single browser session. Data reads also assert the active owner.
  server = createServer(async (req, res) => {
    const { pathname: path } = new URL(req.url, "http://localhost");
    if (req.method === "GET" && readFailures.has(path)) {
      const status = readFailures.get(path);
      if (status === null) return;
      res.writeHead(status, {
        "Content-Type": "text/plain",
        "Cache-Control": "no-store",
        ...(status === 429 ? authRateLimitHeaders : {}),
      });
      return res.end("Falha simulada do servidor.");
    }
    if (path.startsWith("/api/")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const body = bytes.toString();
      const send = (data, status = 200) => {
        res.writeHead(status, {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
        });
        res.end(JSON.stringify(data));
      };
      if (req.method !== "GET" && req.headers["x-csrf-token"] !== "fixture")
        return send({}, 403);
      if (path === "/api/session")
        return send({ user: account, csrf: "fixture", voice: Boolean(account && voiceEnabled) });
      if (path === "/api/login") {
        account = new URLSearchParams(body).get("username");
        if (!profiles.has(account)) profiles.set(account, new Map());
        if (!accountCategories.has(account)) accountCategories.set(account, new Set());
        return send({});
      }
      if (path === "/api/invites/redeem" && req.method === "POST") {
        const parsed = body ? JSON.parse(body) : {};
        lastInviteRedeem = {
          csrf: req.headers["x-csrf-token"],
          body: parsed,
        };
        const token = typeof parsed?.token === "string" ? parsed.token : "";
        const email = typeof parsed?.email === "string" ? parsed.email.trim() : "";
        const password = typeof parsed?.password === "string" ? parsed.password : "";
        if (!token || !validInvites.has(token)) {
          res.setHeader("X-Budgeting-Error", "invite-invalid");
          return send({}, 400);
        }
        if (!email || !email.includes("@")) {
          res.setHeader("X-Budgeting-Error", "invalid-email");
          return send({}, 400);
        }
        if (password.length < 12) {
          res.setHeader("X-Budgeting-Error", "invalid-password");
          return send({}, 400);
        }
        if (profiles.has(email)) {
          res.setHeader("X-Budgeting-Error", "email-already-exists");
          return send({}, 409);
        }
        validInvites.delete(token);
        profiles.set(email, new Map());
        accountCategories.set(email, new Set());
        return send({ email }, 201);
      }
      if (path === "/api/logout") {
        account = null;
        return send({});
      }
      if (!account) return send({}, 401);
      if (req.headers["x-account-id"] !== account) {
        res.setHeader("X-Budgeting-Error", "account-mismatch");
        return send({}, 409);
      }
      const rows = profiles.get(account);
      let categories = accountCategories.get(account);
      if (!categories) {
        categories = new Set();
        accountCategories.set(account, categories);
      }
      if (path === "/api/drafts") {
        const start = bytes.indexOf("RIFF");
        if (start < 0 || bytes.readUInt32LE(start + 24) !== 16000)
          return send({}, 400);
        return send({
          description: "Gasto por voz",
          amount: 4290,
          date: "2026-03-15",
          category: "Café",
          paymentMethod: "pix",
        });
      }
      if (path === "/api/expenses" && req.method === "GET") {
        const kindParam = new URL(req.url, "http://localhost").searchParams.get("kind");
        const list = [...rows.values()];
        return send(
          kindParam === "income" || kindParam === "expense"
            ? list.filter((row) => (row.kind ?? "expense") === kindParam)
            : list,
        );
      }
      if (path === "/api/categories" && req.method === "GET") {
        return send(
          [...categories]
            .sort((a, b) => a.localeCompare(b, "pt-BR"))
            .map((name) => ({ name, icon: resolveMockIcon(account, name) })),
        );
      }
      if (path === "/api/categories" && req.method === "POST") {
        const parsed = body ? JSON.parse(body) : {};
        const name = typeof parsed?.name === "string" ? parsed.name.trim() : "";
        if (!name || name.length > 80) return send({}, 400);
        let icon;
        if (parsed?.icon !== undefined && parsed?.icon !== null && parsed?.icon !== "") {
          const candidate = typeof parsed.icon === "string" ? parsed.icon.trim().toLowerCase() : "";
          if (!MOCK_CATEGORY_ICONS.has(candidate)) {
            res.setHeader("X-Budgeting-Error", "invalid-category-icon");
            return send({}, 400);
          }
          icon = candidate;
        } else {
          icon = mockFallbackIcon(name);
        }
        const normalized = name.toLocaleLowerCase("pt-BR");
        if ([...categories].some((existing) => existing.toLocaleLowerCase("pt-BR") === normalized)) {
          res.setHeader("X-Budgeting-Error", "category-already-exists");
          return send({}, 409);
        }
        categories.add(name);
        if (!accountCategoryIcons.has(account)) accountCategoryIcons.set(account, new Map());
        accountCategoryIcons.get(account).set(name, icon);
        return send({ name, icon }, 201);
      }
      if (path.startsWith("/api/categories/") && req.method === "PUT") {
        const name = decodeURIComponent(path.slice("/api/categories/".length));
        if (!categories.has(name)) return send({}, 404);
        const parsed = body ? JSON.parse(body) : {};
        const candidate = typeof parsed?.icon === "string" ? parsed.icon.trim().toLowerCase() : "";
        if (!MOCK_CATEGORY_ICONS.has(candidate)) {
          res.setHeader("X-Budgeting-Error", "invalid-category-icon");
          return send({}, 400);
        }
        if (!accountCategoryIcons.has(account)) accountCategoryIcons.set(account, new Map());
        accountCategoryIcons.get(account).set(name, candidate);
        return send({ name, icon: candidate }, 200);
      }
      if (path.startsWith("/api/categories/") && req.method === "DELETE") {
        const name = decodeURIComponent(path.slice("/api/categories/".length));
        if (!categories.has(name)) return send({}, 404);
        if ([...rows.values()].some((row) => row.category === name)) {
          res.setHeader("X-Budgeting-Error", "category-in-use");
          return send({}, 409);
        }
        categories.delete(name);
        accountCategoryIcons.get(account)?.delete(name);
        res.writeHead(204, { "Cache-Control": "no-store" });
        return res.end();
      }
      if (path === "/api/expenses/installments" && req.method === "POST") {
        const payload = JSON.parse(body);
        if (!categories.has(payload.category)) {
          res.setHeader("X-Budgeting-Error", "category-not-found");
          return send({}, 400);
        }
        if (payload.paymentMethod !== "credit") {
          res.setHeader("X-Budgeting-Error", "installments-require-credit");
          return send({}, 400);
        }
        const { id: groupId, description, totalAmount, date, category, installments } = payload;
        if (!Number.isInteger(installments) || installments < 2 || installments > 48 || !Number.isInteger(totalAmount) || totalAmount < installments) {
          return send({}, 400);
        }
        const [year, month, day] = date.split("-").map(Number);
        const base = Math.floor(totalAmount / installments);
        const remainder = totalAmount % installments;
        const created = [];
        for (let i = 0; i < installments; i++) {
          const totalMonths = year * 12 + (month - 1) + i;
          const targetYear = Math.floor(totalMonths / 12);
          const targetMonth = (totalMonths % 12) + 1;
          const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
          const targetDay = Math.min(day, lastDay);
          const row = {
            id: `${groupId}-${i + 1}`,
            description,
            amount: base + (i < remainder ? 1 : 0),
            date: [
              String(targetYear).padStart(4, "0"),
              String(targetMonth).padStart(2, "0"),
              String(targetDay).padStart(2, "0"),
            ].join("-"),
            category,
            paymentMethod: "credit",
            installmentGroup: groupId,
            installmentNumber: i + 1,
            installmentTotal: installments,
          };
          rows.set(row.id, row);
          created.push(row);
        }
        return send(created, 201);
      }
      if (path.startsWith("/api/expenses/") && path.endsWith("/installments") && req.method === "PUT") {
        const expenseId = decodeURIComponent(
          path.slice("/api/expenses/".length, -"/installments".length),
        );
        const existing = rows.get(expenseId);
        if (!existing) return send({}, 404);
        if (existing.installmentGroup) {
          res.setHeader("X-Budgeting-Error", "expense-already-installment");
          return send({}, 409);
        }
        const payload = JSON.parse(body);
        if (payload.id !== expenseId) {
          return send({}, 400);
        }
        if (!categories.has(payload.category)) {
          res.setHeader("X-Budgeting-Error", "category-not-found");
          return send({}, 400);
        }
        if (payload.paymentMethod !== "credit") {
          res.setHeader("X-Budgeting-Error", "installments-require-credit");
          return send({}, 400);
        }
        const { description, totalAmount, date, category, installments } = payload;
        if (!Number.isInteger(installments) || installments < 2 || installments > 48 || !Number.isInteger(totalAmount) || totalAmount < installments) {
          return send({}, 400);
        }
        rows.delete(expenseId);
        const groupId = expenseId;
        const [year, month, day] = date.split("-").map(Number);
        const base = Math.floor(totalAmount / installments);
        const remainder = totalAmount % installments;
        const created = [];
        for (let i = 0; i < installments; i++) {
          const totalMonths = year * 12 + (month - 1) + i;
          const targetYear = Math.floor(totalMonths / 12);
          const targetMonth = (totalMonths % 12) + 1;
          const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
          const targetDay = Math.min(day, lastDay);
          const row = {
            id: `${groupId}-${i + 1}`,
            description,
            amount: base + (i < remainder ? 1 : 0),
            date: [
              String(targetYear).padStart(4, "0"),
              String(targetMonth).padStart(2, "0"),
              String(targetDay).padStart(2, "0"),
            ].join("-"),
            category,
            paymentMethod: "credit",
            installmentGroup: groupId,
            installmentNumber: i + 1,
            installmentTotal: installments,
          };
          rows.set(row.id, row);
          created.push(row);
        }
        return send(created, 200);
      }
      if (path.startsWith("/api/expenses/installments/") && req.method === "DELETE") {
        const groupId = decodeURIComponent(path.slice("/api/expenses/installments/".length));
        let deleted = 0;
        for (const [id, row] of [...rows.entries()]) {
          if (row.installmentGroup === groupId) {
            rows.delete(id);
            deleted++;
          }
        }
        if (!deleted) return send({}, 404);
        res.writeHead(204, { "Cache-Control": "no-store" });
        return res.end();
      }
      if (path.startsWith("/api/expenses")) {
        if (req.method === "DELETE") {
          if (!rows.delete(path.split("/").pop())) return send({}, 404);
          res.writeHead(204, { "Cache-Control": "no-store" });
          return res.end();
        }
        const row = JSON.parse(body);
        const kind = row.kind === "income" ? "income" : "expense";
        if (!categories.has(row.category)) {
          res.setHeader("X-Budgeting-Error", "category-not-found");
          return send({}, 400);
        }
        if (kind === "expense" && !row.paymentMethod) {
          res.setHeader("X-Budgeting-Error", "payment-method-required");
          return send({}, 400);
        }
        const existing = rows.get(row.id);
        if (req.method === "PUT" && existing?.installmentGroup && kind === "income") {
          res.setHeader("X-Budgeting-Error", "income-cannot-be-installment");
          return send({}, 400);
        }
        const normalized = {
          ...row,
          kind,
          paymentMethod: row.paymentMethod ?? null,
        };
        const saved = req.method === "PUT" && existing
          ? {
              ...normalized,
              ...(existing.installmentGroup ? {
                installmentGroup: existing.installmentGroup,
                installmentNumber: existing.installmentNumber,
                installmentTotal: existing.installmentTotal,
              } : {}),
            }
          : normalized;
        rows.set(saved.id, saved);
        return send(saved, req.method === "POST" ? 201 : 200);
      }
      return send({}, 404);
    }
    try {
      const file = path === "/" ? "index.html" : path.slice(1);
      const bytes = await readFile(new URL("../dist/" + file, import.meta.url));
      let body = bytes;
      if (shellRevision && file === "index.html") {
        body = bytes
          .toString()
          .replace("</title>", ` (${shellRevision})</title>`);
      }
      if (shellRevision && file === "sw.js") {
        body = bytes
          .toString()
          .replace(/(const name = "[^"]+)(";)/, `$1-${shellRevision}$2`);
      }
      const types = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".png": "image/png",
        ".webmanifest": "application/manifest+json",
      };
      res.writeHead(200, {
        "Content-Type": types[extname(file)] || "application/octet-stream",
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = "http://127.0.0.1:" + server.address().port;
});
test.afterEach(() => {
  account = null;
  voiceEnabled = true;
  readFailures.clear();
  validInvites.clear();
  accountCategoryIcons.clear();
  lastInviteRedeem = null;
});
test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function login(page, email) {
  // Playwright inclui o argumento de fill nos logs quando a ação falha.
  await page.getByLabel("E-mail").evaluate((field, value) => { field.value = value; }, email);
  await page.getByLabel("Senha").evaluate((field, value) => { field.value = value; }, loginPassword);
  await page.getByRole("button", { name: "Entrar no Ecoa" }).click();
}

async function cachedHistoryCounts(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("budgeting-history");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const request = db.transaction("history").objectStore("history").getAll();
        request.onsuccess = () => resolve({
          snapshots: request.result.length,
          expenses: request.result.flatMap((snapshot) => snapshot.expenses).length,
        });
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
}

async function synchronizedDiary(page, extraCategories = []) {
  account = null;
  const email = "historico@example.test";
  const expense = {
    id: "historico", date: "2026-03-15", description: "Gasto fictício sincronizado",
    amount: 850, category: "Transporte",
  };
  profiles.set(email, new Map([[expense.id, expense]]));
  accountCategories.set(email, new Set([expense.category, ...extraCategories]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);
  const saved = page.getByRole("heading", { name: expense.description });
  await expect(saved).toBeVisible();
  await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 1, expenses: 1 });
  return { saved, email, expense };
}

async function spyMicrophone(page, context) {
  await context.grantPermissions(["microphone"], { origin: url });
  await page.addInitScript(() => {
    const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.captureStarts = 0;
    navigator.mediaDevices.getUserMedia = (...args) => {
      window.captureStarts++;
      return capture(...args);
    };
  });
}

test("limite de login informa o excesso e permite tentar entrar novamente", async ({ page }) => {
  await page.goto(url);
  await expect(page).toHaveTitle("Ecoa");
  await expect(page.locator(".brand").getByText("Ecoa", { exact: true })).toBeVisible();
  const endpoint = url + "/api/login";
  await page.route(endpoint, (route) => route.fulfill({ status: 429, headers: authRateLimitHeaders }));
  await login(page, "limite-login@example.test");
  const notice = page.getByText("Muitas solicitações. Aguarde e tente novamente.");
  await expect(notice).toBeVisible();
  await page.unroute(endpoint);
  await page.getByRole("button", { name: "Entrar no Ecoa" }).click();
  await expect(page.getByRole("heading", { name: "Meu diário" })).toHaveClass("sr-only");
  await expect(page.locator(".brand:visible")).toHaveText("Ecoa");
  await expect(notice).toHaveCount(0);
});

for (const [endpoint, status] of [["session", 503], ["expenses", 503], ["categories", 503], ["session", 429]]) {
  test(`erro ${status} em ${endpoint} preserva consulta do histórico e permite atualizar`, async ({ page }) => {
    const { saved, email, expense } = await synchronizedDiary(page);
    const lastSync = page.getByText(/^Última sincronização/);
    const previouslySyncedAt = await lastSync.textContent();
    const add = page.getByRole("button", { name: "Novo lançamento por voz" });
    const notice = page.getByText(status === 429
      ? "Muitas solicitações. O histórico está disponível apenas para consulta. Aguarde e tente atualizar."
      : "Serviço temporariamente indisponível. O histórico está disponível apenas para consulta.");
    const path = `/api/${endpoint}`;
    readFailures.set(path, status);
    profiles.get(email).set(expense.id, { ...expense, description: "Gasto atualizado no servidor" });
    await page.clock.setFixedTime(new Date(2026, 2, 15, 13));

    const denied = page.waitForResponse((response) => response.url() === url + path && response.status() === status);
    await page.reload();
    await denied;
    await expect(saved).toBeVisible();
    await expect(notice).toBeVisible();
    await expect(lastSync).toHaveText(previouslySyncedAt);
    await expect(add).toBeDisabled();
    await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Excluir" })).toHaveCount(0);

    readFailures.delete(path);
    await page.getByRole("button", { name: "Atualizar" }).click();
    await expect(page.getByRole("heading", { name: "Gasto atualizado no servidor" })).toBeVisible();
    await expect(notice).toHaveCount(0);
    await expect(lastSync).not.toHaveText(previouslySyncedAt);
    await expect(add).toBeEnabled();
  });
}

test("reabrir no erro 502 usa a página sincronizada quando ela está em cache", async ({ page }) => {
  const { saved } = await synchronizedDiary(page);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  readFailures.set("/", 502);
  readFailures.set("/api/session", 503);
  expect((await page.reload()).status()).toBe(200);
  await expect(saved).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo lançamento por voz" })).toBeDisabled();
  readFailures.delete("/api/session");

  readFailures.set("/", 404);
  expect((await page.reload()).status()).toBe(404);
  const removed = await page.evaluate(async () => {
    const shell = (await caches.keys()).find((key) => key.startsWith("budgeting-shell-"));
    return shell && (await caches.open(shell)).delete("/index.html");
  });
  expect(removed).toBe(true);

  readFailures.set("/", 502);
  expect((await page.reload()).status()).toBe(502);
  readFailures.delete("/");
  expect((await page.reload()).status()).toBe(200);
  await expect(saved).toBeVisible();
});

for (const status of [503, 429]) {
  test(`logout revoga a sessão mesmo quando a consulta retorna ${status}`, async ({ page }) => {
    const { saved, email } = await synchronizedDiary(page);
    await page.getByRole("button", { name: "Ajustes" }).click();
    readFailures.set("/api/session", status);
    const logout = page.waitForResponse((response) =>
      response.url() === url + "/api/logout" && response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await page.getByRole("button", { name: "Sim, sair" }).click();
    expect((await logout).ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
    const history = await page.request.get(url + "/api/expenses", { headers: { "X-Account-ID": email } });
    expect(history.status()).toBe(401);
    expect((await page.request.get(url + "/api/session")).status()).toBe(status);
    await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });
    await expect(saved).toHaveCount(0);
  });
}

test("token rejeitado mantém a saída pendente durante o limite de sessão", async ({ page }) => {
  const { saved, email } = await synchronizedDiary(page);
  const logoutUrl = url + "/api/logout";
  await page.route(logoutUrl, (route) => route.fulfill({ status: 403 }), { times: 1 });
  await page.getByRole("button", { name: "Ajustes" }).click();
  readFailures.set("/api/session", 429);
  const rejected = page.waitForResponse((response) => response.url() === logoutUrl);
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await page.getByRole("button", { name: "Sim, sair" }).click();
  expect((await rejected).status()).toBe(403);
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(page.getByText("Muitas solicitações. Aguarde e tente novamente.")).toBeVisible();
  await expect(saved).toHaveCount(0);
  expect(account).toBe(email);

  const retryRequests = [];
  page.on("request", (request) => {
    if (request.url() === url + "/api/session" || request.url() === logoutUrl)
      retryRequests.push(request.method());
  });
  readFailures.delete("/api/session");
  await page.getByRole("button", { name: "Verificar conexão" }).click();
  await expect.poll(() => account).toBeNull();
  await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });
  expect(retryRequests).toEqual(["GET", "POST"]);
  await expect(saved).toHaveCount(0);
});

test("primeira leitura indisponível após troca de conta não reapresenta a cópia anterior", async ({ page }) => {
  const { saved, expense } = await synchronizedDiary(page);
  const nextExpense = { ...expense, description: "Gasto fictício da outra conta" };
  const otherAccount = "outra-conta@example.test";
  profiles.set(otherAccount, new Map([[nextExpense.id, nextExpense]]));
  accountCategories.set(otherAccount, new Set([nextExpense.category]));
  readFailures.set("/api/expenses", 503);
  account = otherAccount;

  const refresh = page.getByRole("button", { name: "Atualizar" });
  const firstRead = page.waitForResponse((response) => response.url() === url + "/api/expenses" && response.status() === 503);
  await refresh.click();
  await firstRead;
  await expect(page.getByText("Nenhuma cópia do histórico disponível.")).toBeVisible();
  await expect(saved).toHaveCount(0);
  expect(await cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });

  readFailures.delete("/api/expenses");
  await refresh.click();
  await expect(page.getByRole("heading", { name: nextExpense.description })).toBeVisible();
  await expect(saved).toHaveCount(0);
});

test("rejeição de acesso invalida o histórico mesmo após outra leitura responder 503", async ({ page }) => {
  const { saved } = await synchronizedDiary(page);
  readFailures.set("/api/expenses", 503);
  const failedRead = page.waitForResponse((response) => response.url() === url + "/api/expenses" && response.status() === 503);
  await page.route(url + "/api/categories", async (route) => {
    await failedRead;
    await route.fulfill({ status: 409, json: {} });
  });
  await page.getByRole("button", { name: "Atualizar" }).click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(saved).toHaveCount(0);
  expect(await cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });

  readFailures.set("/api/session", 503);
  await page.reload();
  await expect(page.getByRole("button", { name: "Verificar conexão" })).toBeVisible();
  await expect(saved).toHaveCount(0);
});

for (const status of [401, 409]) {
  test(`exclusão rejeitada com ${status} invalida a cópia antes da revalidação`, async ({ page, context }) => {
    const { expense } = await synchronizedDiary(page);
    await page.route(`${url}/api/expenses/${expense.id}`, (route) => {
      account = status === 401 ? null : "outra-conta@example.test";
      // Manter a consulta de sessão pendente até a aba fechar.
      readFailures.set("/api/session", null);
      return route.continue();
    });
    await page.getByRole("button", { name: expense.description }).click();
    await page.getByRole("button", { name: "Excluir", exact: true }).click();
    const rejection = page.waitForResponse(response =>
      response.request().method() === "DELETE" && response.status() === status,
    );
    const revalidation = page.waitForRequest(url + "/api/session");
    await page.getByRole("button", { name: "Sim, excluir" }).click();
    await rejection;
    await revalidation;
    await page.close();

    readFailures.set("/api/session", 503);
    const reopened = await context.newPage();
    await reopened.clock.setFixedTime(new Date(2026, 2, 15, 12));
    await reopened.goto(url);
    await expect(reopened.getByRole("button", { name: "Verificar conexão" })).toBeVisible();
    await expect(reopened.getByRole("heading", { name: expense.description })).toHaveCount(0);
    expect(await cachedHistoryCounts(reopened)).toEqual({ snapshots: 0, expenses: 0 });
  });
}

test("rejeição de acesso oculta a cópia quando a revalidação retorna 429", async ({ page }) => {
  const { saved, expense } = await synchronizedDiary(page);
  readFailures.set("/api/session", 429);
  await page.route(`${url}/api/expenses/${expense.id}`, (route) => route.fulfill({ status: 403 }));
  await page.getByRole("button", { name: expense.description }).click();
  await page.getByRole("button", { name: "Excluir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(page.getByText("Muitas solicitações. Aguarde e tente novamente.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(saved).toHaveCount(0);
  expect(await cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });
});

test("rejeição de acesso na leitura após exclusão revoga o histórico", async ({ page }) => {
  const { saved, expense } = await synchronizedDiary(page);
  readFailures.set("/api/expenses", 503);
  readFailures.set("/api/categories", 403);
  await page.route(`${url}/api/expenses/${expense.id}`, async (route) => {
    const response = await route.fetch();
    expect(response.status()).toBe(204);
    account = null;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: expense.description }).click();
  await page.getByRole("button", { name: "Excluir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(saved).toHaveCount(0);
  await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });
});

for (const operation of ["criação", "edição", "exclusão"]) {
  test(`${operation} confirmada continua visível quando a leitura do histórico falha`, async ({ page }) => {
    const { saved, expense } = await synchronizedDiary(page);
    const expensesUrl = url + "/api/expenses";
    const editedText = "Gasto alterado na resposta da API";
    const formText = "Gasto preenchido no formulário";
    const description = page.getByRole("heading", { name: editedText });
    const writes = [];
    let failRead = true;
    const { promise: release, resolve: releaseRead } = Promise.withResolvers();
    await page.route(`${expensesUrl}**`, async (route) => {
      const method = route.request().method();
      if (method === "GET") {
        if (!failRead) return route.continue();
        await release;
        return route.fulfill({ status: 503 });
      }
      writes.push(method);
      if (method === "DELETE") return route.continue();
      const response = await route.fetch();
      return route.fulfill({ response, json: { ...(await response.json()), description: editedText } });
    });
    const lastSync = page.getByText(/^Última sincronização/);
    const originalSync = await lastSync.textContent();
    await page.clock.setFixedTime(new Date(2026, 2, 15, 13));
    try {
      if (operation === "exclusão") {
        await page.getByRole("button", { name: expense.description }).click();
        await page.getByRole("button", { name: "Excluir", exact: true }).click();
        await page.getByRole("button", { name: "Sim, excluir" }).click();
        await expect(page.getByText("Gasto excluído.", { exact: true })).toBeVisible();
        await expect(saved).toHaveCount(0);
      } else {
        if (operation === "criação") {
          await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
          await page.getByRole("button", { name: "Preencher manualmente" }).click();
        } else {
          await page.getByRole("button", { name: expense.description }).click();
          await page.getByRole("button", { name: "Editar", exact: true }).click();
        }
        const editor = page.getByRole("dialog");
        await editor.getByLabel("Descrição").fill(formText);
        await editor.getByLabel("Valor (R$)", { exact: true }).fill("8,50");
        await editor.getByRole("button", { name: "Pix" }).click();
        await editor.getByLabel("Categoria", { exact: true }).selectOption(expense.category);
        const submit = operation === "criação" ? "Confirmar gasto" : "Salvar alterações";
        await editor.getByRole("button", { name: submit }).click();
        await expect(editor).toHaveCount(0);
        await expect(description).toBeVisible();
        await expect(page.getByText(operation === "criação" ? "Gasto confirmado." : "Alterações salvas.")).toBeVisible();
      }
    } finally {
      releaseRead();
    }
    const warning = page.getByText("A sincronização do histórico está pendente.", { exact: false });
    const retry = page.getByRole("button", { name: "Tentar sincronizar" });
    await expect(warning).toBeVisible();
    await expect(lastSync).toHaveText(originalSync);
    const failedRetry = page.waitForResponse((response) => response.url() === expensesUrl && response.status() === 503);
    await retry.click();
    await failedRetry;
    await expect(retry).toBeEnabled();
    await expect(warning).toBeVisible();
    if (operation === "exclusão") await expect(saved).toHaveCount(0);
    else await expect(description).toBeVisible();

    let sessionRequests = 0;
    await page.route(url + "/api/session", (route) => {
      sessionRequests++;
      return route.fulfill({ status: 429, headers: authRateLimitHeaders });
    });
    failRead = false;
    const retryAfterRecovery = operation === "exclusão"
      ? page.getByRole("button", { name: "Atualizar" })
      : retry;
    await retryAfterRecovery.click();
    await expect(warning).toHaveCount(0);
    await expect(lastSync).not.toHaveText(originalSync);
    await expect(page.getByRole("button", { name: "Novo lançamento por voz" })).toBeEnabled();
    if (operation === "exclusão") await expect(saved).toHaveCount(0);
    else await expect(page.getByRole("heading", { name: formText })).toBeVisible();
    expect(sessionRequests).toBe(0);
    expect(writes).toEqual([{ criação: "POST", edição: "PUT", exclusão: "DELETE" }[operation]]);
  });
}

test("conflito de repetição mantém campos e cópia sem revalidar a sessão", async ({ page }) => {
  const { email } = await synchronizedDiary(page, ["Casa"]);
  const requests = [];
  await page.route(url + "/api/expenses", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) {
      await route.fetch();
      return route.abort();
    }
    return route.fulfill({
      status: 409,
      json: {},
      headers: { "X-Budgeting-Error": "expense-retry-conflict" },
    });
  });
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("button", { name: "Preencher manualmente" }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  const description = editor.getByLabel("Descrição");
  const price = editor.getByLabel("Valor (R$)", { exact: true });
  const date = editor.getByLabel("Data", { exact: true });
  const category = editor.getByLabel("Categoria", { exact: true });
  const save = editor.getByRole("button", { name: "Confirmar gasto" });
  const alert = editor.getByRole("alert");
  await description.fill("Primeiro envio fictício");
  await price.fill("21,90");
  await date.fill("2026-03-12");
  await editor.getByRole("button", { name: "Pix" }).click();
  await category.selectOption("Casa");
  await save.click();
  await expect(alert).toContainText("Sem resposta do servidor");
  expect(profiles.get(email).get(requests[0].id)).toEqual(requests[0]);

  let sessionRequests = 0;
  await page.route(url + "/api/session", (route) => {
    sessionRequests++;
    return route.fulfill({ status: 503, json: {} });
  });
  await description.fill("Segunda versão fictícia");
  const conflict = page.waitForResponse(response =>
    response.request().method() === "POST" && response.status() === 409,
  );
  await save.click();
  await conflict;
  await expect(alert).toBeVisible();
  await expect(alert).not.toContainText("Sem resposta do servidor");
  await expect(description).toHaveValue("Segunda versão fictícia");
  await expect(price).toHaveValue("21,90");
  await expect(date).toHaveValue("2026-03-12");
  await expect(category).toHaveValue("Casa");
  expect(requests).toHaveLength(2);
  expect(requests[1].id).toBe(requests[0].id);
  expect(requests[1].description).not.toBe(requests[0].description);
  expect(sessionRequests).toBe(0);
  expect(profiles.get(email).get(requests[0].id)).toEqual(requests[0]);
  expect(await cachedHistoryCounts(page)).toEqual({ snapshots: 1, expenses: 1 });
});

test("consulta offline e logout eliminam o histórico em todas as abas", async ({
  page,
  context,
}) => {
  accountCategories.set("a@example.test", new Set(["Restaurantes"]));
  await page.goto(url);
  await login(page, "a@example.test");
  const add = page.getByRole("button", { name: "Novo lançamento por voz" });
  await expect(add).toBeEnabled();
  const bounds = await add.boundingBox();
  expect(bounds.width).toBeGreaterThanOrEqual(52);
  expect(bounds.height).toBeGreaterThanOrEqual(52);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(page.viewportSize().width);
  await add.click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  await expect(page.getByLabel("Valor (R$)", { exact: true })).toBeFocused();
  await page.getByLabel("Descrição").fill("Almoço de teste");
  await page.getByLabel("Valor (R$)", { exact: true }).fill("42,90");
  await page.getByRole("button", { name: "Pix" }).click();
  await page.getByLabel("Categoria", { exact: true }).selectOption("Restaurantes");
  await page.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(
    page.getByRole("heading", { name: "Almoço de teste" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Almoço de teste" }).click();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByLabel("Valor (R$)", { exact: true }).fill("43,90");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.locator(".summary>strong")).toContainText("43,90");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBeTruthy();
  const second = await context.newPage();
  await second.goto(url);
  await expect(
    second.getByRole("heading", { name: "Almoço de teste" }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Almoço de teste" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo lançamento por voz" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
  const cachedPaths = await page.evaluate(async () => {
    const entries = await Promise.all((await caches.keys()).map(async (key) =>
      (await (await caches.open(key)).keys()).map((request) => new URL(request.url).pathname)
    ));
    return entries.flat();
  });
  expect(cachedPaths.some((path) => path.startsWith("/api/"))).toBe(false);
  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await page.getByRole("button", { name: "Sim, sair" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect(second.getByLabel("E-mail")).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => account).toBeNull();
  await login(page, "b@example.test");
  await expect(
    page.getByText("Nenhum lançamento em", { exact: false }),
  ).toBeVisible();
  await expect(
    second.getByText("Nenhum lançamento em", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("Almoço de teste")).toHaveCount(0);
  expect((await cachedHistoryCounts(page)).expenses).toBe(0);
});

test("sair revoga a sessão mesmo quando a cópia offline não pode ser apagada", async ({ page }) => {
  account = null;
  const email = "falha-de-limpeza@example.test";
  const expense = { id: "sair", date: "2026-03-15", description: "Gasto fictício de saída", amount: 850, category: "Transporte" };
  profiles.set(email, new Map([[expense.id, expense]]));
  accountCategories.set(email, new Set([expense.category]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.addInitScript(() => {
    const remove = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (key) {
      if (this.name === "history" && !window.allowHistoryDelete)
        throw new DOMException("Falha simulada na limpeza.", "UnknownError");
      return remove.call(this, key);
    };
  });
  await page.goto(url);
  await login(page, email);
  const saved = page.getByRole("heading", { name: expense.description });
  await expect(saved).toBeVisible();
  await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 1, expenses: 1 });

  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await page.getByRole("button", { name: "Sim, sair" }).click();
  await expect(page.getByRole("status")).toHaveText("Falha simulada na limpeza.");
  const historyStatus = () => page.evaluate(async (user) => {
    const response = await fetch("/api/expenses", {
      cache: "no-store",
      headers: { "X-Account-ID": user },
    });
    return response.status;
  }, email);
  expect(await historyStatus()).toBe(401);
  expect(await cachedHistoryCounts(page)).toEqual({ snapshots: 1, expenses: 1 });

  await page.reload();
  await expect(page.getByRole("status")).toHaveText("Falha simulada na limpeza.");
  await expect(saved).toHaveCount(0);
  await login(page, "nova-conta@example.test");
  await expect(page.getByRole("alert")).toHaveText("Reconecte e sincronize a saída antes de entrar.");
  expect(await historyStatus()).toBe(401);

  await page.evaluate(() => { window.allowHistoryDelete = true; });
  await page.getByRole("button", { name: "Verificar conexão" }).click();
  await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });
  await login(page, "nova-conta@example.test");
  await expect(page.getByText("Nenhum lançamento em", { exact: false })).toBeVisible();
  await expect(saved).toHaveCount(0);
});

test("sessão revogada enquanto offline elimina a cópia ao reconectar", async ({ page, context }) => {
  account = null;
  const email = "sessao-revogada@example.test";
  const expense = { id: "revogado", date: "2026-03-15", description: "Passagem fictícia", amount: 850, category: "Transporte" };
  profiles.set(email, new Map([[expense.id, expense]]));
  accountCategories.set(email, new Set([expense.category]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);
  const saved = page.getByRole("heading", { name: expense.description });
  await expect(saved).toBeVisible();
  await expect.poll(() => cachedHistoryCounts(page)).toEqual({ snapshots: 1, expenses: 1 });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  account = null;
  await page.reload();
  await expect(saved).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo lançamento por voz" })).toBeDisabled();

  const sessionCheck = page.waitForResponse((response) => response.url() === url + "/api/session");
  await context.setOffline(false);
  expect((await sessionCheck).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(saved).toHaveCount(0);
  expect(await cachedHistoryCounts(page)).toEqual({ snapshots: 0, expenses: 0 });
});

test("voz abre rascunho editável e descartar mantém o histórico intacto", async ({
  page,
  context,
}) => {
  account = null;
  accountCategories.set("voz@example.test", new Set(["Café"]));
  await context.grantPermissions(["microphone"], { origin: url });
  await page.goto(url);
  await login(page, "voz@example.test");
  let requests = 0;
  page.on("request", (request) => { if (request.url() === url + "/api/drafts") requests++; });
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await expect(page.getByRole("dialog", { name: "Registro por voz" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gravar lançamento" })).toBeFocused();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(stop).toBeEnabled();
  // Allow the fake microphone to deliver at least one audio frame.
  await page.waitForTimeout(450);
  await stop.click();
  await expect(page.getByLabel("Descrição")).toHaveValue("Gasto por voz");
  await expect(page.getByLabel("Valor (R$)", { exact: true })).toHaveValue(
    "42,90",
  );
  await expect(page.getByLabel("Categoria", { exact: true })).toHaveValue(
    "Café",
  );
  await expect(page.getByRole("heading", { name: "Revisar rascunho" })).toBeFocused();
  await page.getByLabel("Descrição").fill("Descrição revisada");
  const discard = page.getByRole("button", { name: "Descartar rascunho", exact: true });
  const confirmation = page.getByRole("dialog", { name: "Descartar rascunho?" });
  await discard.click();
  const keepEditing = confirmation.getByRole("button", { name: "Continuar editando" });
  await expect(keepEditing).toBeFocused();
  await keepEditing.click();
  await expect(page.getByLabel("Descrição")).toHaveValue("Descrição revisada");
  await expect(discard).toBeFocused();
  await discard.click();
  await confirmation.getByRole("button", { name: "Descartar e fechar" }).click();
  expect(requests).toBe(1);
  expect(profiles.get(account).size).toBe(0);
  await expect(
    page.getByText("Nenhum lançamento em", { exact: false }),
  ).toBeVisible();
});

test("atalho do manifesto abre a voz e preserva a alternativa de um toque", async ({
  page,
  context,
}) => {
  account = null;
  await page.goto(url);
  const response = await page.request.get(url + "/manifest.webmanifest");
  const manifest = await response.json();
  expect(manifest.name).toBe("Ecoa");
  expect(manifest.short_name).toBe("Ecoa");
  const shortcut = manifest.shortcuts.find(({ name }) => name === "Gravar gasto");
  expect(shortcut).toBeDefined();
  expect(shortcut.description).toBe("Abrir o Ecoa no modo de gravação de um gasto");

  await page.goto(new URL(shortcut.url, url).href);
  await login(page, "atalho@example.test");
  await expect(page.getByRole("dialog")).toBeVisible();
  const start = page.getByRole("button", { name: "Gravar lançamento", exact: true });
  await expect(start).toBeFocused();
  await expect(page).toHaveURL(url + "/");
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBeTruthy();
  await context.setOffline(true);
  await page.goto(new URL(shortcut.url, url).href);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(start).toBeDisabled();
});

test("atalho instalado abre a voz sem capturar até o toque explícito", async ({ page, context }) => {
  account = null;
  let audioRequests = 0;
  page.on("request", (request) => {
    if (request.url() === url + "/api/drafts") audioRequests++;
  });
  await spyMicrophone(page, context);
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query === "(display-mode: standalone)" ? { matches: true } : original(query);
  });
  await page.goto(url + "/?acao=gravar");
  await login(page, "instalado@example.test");
  const start = page.getByRole("button", { name: "Gravar lançamento", exact: true });
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(start).toBeFocused();
  expect(await page.evaluate(() => window.captureStarts)).toBe(0);
  await start.click();
  await expect(stop).toBeEnabled();
  expect(await page.evaluate(() => window.captureStarts)).toBe(1);
  await page.getByRole("button", { name: "Cancelar gravação" }).click();
  await expect(start).toBeFocused();
  expect(audioRequests).toBe(0);
  expect(profiles.get(account).size).toBe(0);
});

test("totais por categoria acompanham o período e filtram o histórico", async ({
  page,
}) => {
  account = null;
  const fixtures = [
    ["2026-03-15", "Almoço de domingo", 5000, "Alimentação"],
    ["2026-03-09", "Ônibus de segunda", 1000, "Transporte"],
    ["2026-03-08", "Café da semana anterior", 2000, "Alimentação"],
    ["2026-01-21", "Mercado de janeiro", 3000, "Mercado"],
  ];
  const rows = fixtures.map(([date, description, amount, category], index) => {
    const id = String(index);
    return [id, { id, date, description, amount, category }];
  });
  profiles.set("periodo@example.test", new Map(rows));
  accountCategories.set("periodo@example.test", new Set(["Alimentação", "Transporte", "Mercado"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, "periodo@example.test");
  const categories = page.getByRole("region", { name: "Por categoria" });
  const food = categories.getByRole("button", { name: /Alimentação/ });
  const transport = categories.getByRole("button", { name: /Transporte/ });
  const market = categories.getByRole("button", { name: /Mercado/ });
  const lunch = page.getByRole("heading", { name: "Almoço de domingo" });
  const bus = page.getByRole("heading", { name: "Ônibus de segunda" });
  const coffee = page.getByRole("heading", { name: "Café da semana anterior" });
  const groceries = page.getByRole("heading", { name: "Mercado de janeiro" });
  await expect(lunch).toBeVisible();
  await expect(coffee).toBeVisible();
  await expect(groceries).toHaveCount(0);
  await expect(food).toContainText("70,00");
  await expect(transport).toContainText("12,5%");
  await expect(categories.locator(".legend").getByRole("button")).toHaveCount(2);

  await page.getByRole("button", { name: "Diário", exact: true }).click();
  await expect(lunch).toBeVisible();
  await expect(bus).toHaveCount(0);
  await expect(food).toContainText("50,00");
  await expect(food).toContainText("100%");
  await expect(transport).toHaveCount(0);
  await page.getByRole("button", { name: "Semanal", exact: true }).click();
  await expect(bus).toBeVisible();
  await expect(coffee).toHaveCount(0);
  await expect(food).toContainText("83,3%");
  await expect(transport).toContainText("10,00");
  await page.getByRole("button", { name: "Anual", exact: true }).click();
  await expect(groceries).toBeVisible();
  await expect(food).toContainText("63,6%");
  await expect(market).toContainText("30,00");

  await page.setViewportSize({ width: 320, height: 700 });
  await food.click();
  await expect(food).toHaveAccessibleName(/Filtrar gastos recentes por Alimentação/);
  await expect(food).toHaveAttribute("aria-pressed", "true");
  const filtered = categories.getByRole("button", { name: "Ver gastos filtrados" });
  await expect(filtered).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await filtered.focus();
  await page.keyboard.press("Enter");
  const recentTitle = page.getByRole("heading", { name: "Lançamentos recentes" });
  await expect(recentTitle).toBeFocused();
  await expect(recentTitle).toBeInViewport();
  await expect(page).toHaveURL(url + "/");
  await expect(lunch).toBeVisible();
  await expect(coffee).toBeVisible();
  await expect(bus).toHaveCount(0);
  await page.getByRole("button", { name: "Limpar filtro" }).click();
  await expect(food).toHaveAttribute("aria-pressed", "false");
  await expect(filtered).toHaveCount(0);
  await expect(bus).toBeVisible();
  await page.getByRole("button", { name: "Mensal", exact: true }).click();
  await page.getByLabel("Selecionar mês").fill("2026-01");
  await expect(groceries).toBeVisible();
  await expect(market).toContainText("100%");
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(groceries).toHaveCount(0);
  await expect(categories.getByText("Sem gastos neste período.")).toBeVisible();
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(groceries).toBeVisible();
});

test("tema segue o sistema e lembra a escolha no diário e no login", async ({
  page,
}) => {
  account = null;
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(url);
  const toggle = page.getByRole("button", { name: "Tema escuro" });
  const root = page.locator("html");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(root).toHaveCSS("color-scheme", "dark");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await login(page, "tema@example.test");
  await expect(page.getByRole("heading", { name: "Meu diário" })).toHaveClass("sr-only");
  await page.getByRole("button", { name: "Ajustes" }).click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(root).toHaveCSS("color-scheme", "dark");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await page.getByRole("button", { name: "Sim, sair" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(root).toHaveCSS("color-scheme", "light");
});

test("recarregar recebe a nova versão mesmo com outra aba aberta", async ({
  page,
  context,
}) => {
  account = null;
  await page.goto(url);
  const originalTitle = await page.title();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBeTruthy();
  const second = await context.newPage();
  await second.goto(url);

  shellRevision = "atualizada";
  try {
    await page.reload();
    await expect(page).toHaveTitle(`${originalTitle} (atualizada)`);
    await expect(second).toHaveTitle(originalTitle);
    await expect.poll(() =>
      page.evaluate(async () => {
        const shells = (await caches.keys()).filter((key) =>
          key.startsWith("budgeting-shell-"),
        );
        return shells.length === 1 && shells[0].endsWith("-atualizada");
      }),
    ).toBeTruthy();
    await context.setOffline(true);
    await page.reload();
    await expect(page).toHaveTitle(`${originalTitle} (atualizada)`);
  } finally {
    shellRevision = "";
  }
});

test("navegação responsiva, foco do editor e movimento reduzido", async ({ page }) => {
  account = null;
  const email = "navegacao@example.test";
  const date = "2026-03-15";
  const names = ["Mercado", "Transporte", "Casa", "Lazer", "Café", "Oficina"];
  profiles.set(email, new Map(names.map((category, index) => {
    const id = String(index);
    return [id, { id, category, date, amount: 1500 + index, description: `Gasto de ${category}` }];
  })));
  accountCategories.set(email, new Set(names));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url);
  await login(page, email);
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const add = nav.getByRole("button", { name: "Novo lançamento por voz" });
  await expect(add).toBeEnabled();
  await expect(page.locator(".category-donut-svg")).toHaveCount(1);
  await expect(page.locator(".legend-other-toggle")).toContainText("Outras (1 categoria)");
  await expect(nav.getByRole("button", { name: "Análises" })).toHaveCount(0);
  await expect(nav.locator(".shell-link")).toHaveCount(3);
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 852 });
    const bounds = await add.boundingBox();
    if (width < 1024) {
      expect(bounds.width).toBeGreaterThanOrEqual(52);
      expect(bounds.height).toBeGreaterThanOrEqual(52);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    } else {
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 852 });
  await page.locator(".legend-other-toggle").click();
  const marketCategory = page.getByRole("button", { name: /Filtrar gastos recentes por Mercado/ });
  await marketCategory.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Limpar filtro" })).toBeVisible();
  await page.getByRole("button", { name: "Ver histórico" }).click();
  await expect(page).toHaveURL(/#historico$/);
  await expect(nav.getByRole("button", { name: "Histórico" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("main")).toBeFocused();
  const duration = await page.locator(".screen-content").evaluate((element) =>
    parseFloat(getComputedStyle(element).animationDuration)
  );
  expect(duration).toBeLessThan(0.001);
  await expect(page.getByRole("group", { name: "Filtrar por categoria" }).getByRole("button", { name: "Mercado" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Gasto de Mercado" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gasto de Casa" })).toHaveCount(0);
  await nav.getByRole("button", { name: "Início" }).click();
  await expect(page.getByRole("heading", { name: "Gasto de Mercado" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Limpar filtros" })).toBeVisible();
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(page.getByRole("button", { name: "Limpar filtros" })).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Meu diário" })).toHaveClass("sr-only");

  await add.click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  const dialog = page.getByRole("dialog", { name: "Novo gasto" });
  const price = dialog.getByLabel("Valor (R$)", { exact: true });
  await expect(price).toBeFocused();
  await page.setViewportSize({ width: 390, height: 430 });
  expect(await dialog.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(430);
  await dialog.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(price).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByRole("alert")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(add).toBeFocused();
});

test("exclusão mantém confirmação e não remove se cancelada", async ({ page }) => {
  account = null;
  const email = "exclusao@example.test";
  const expense = { id: "excluir", category: "Casa", date: "2026-03-15", amount: 1500, description: "Gasto a excluir" };
  profiles.set(email, new Map([[expense.id, expense]]));
  accountCategories.set(email, new Set([expense.category]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);
  await page.getByRole("button", { name: expense.description }).click();
  const remove = page.getByRole("button", { name: "Excluir", exact: true });
  await remove.click();
  await expect(page.getByText("Excluir este gasto?")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(remove).toBeFocused();
  expect(profiles.get(email).size).toBe(1);
  await remove.click();
  await page.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(page.getByText("Gasto excluído.")).toBeVisible();
  expect(profiles.get(email).size).toBe(0);
});

test("limite de voz gera um rascunho que só é salvo ao confirmar", async ({ page, context }) => {
  account = null;
  const email = "voz-limite@example.test";
  accountCategories.set(email, new Set(["Café"]));
  await context.grantPermissions(["microphone"], { origin: url });
  await page.clock.install({ time: new Date(2026, 2, 15, 12) });
  await page.goto(url);
  await login(page, email);
  let requests = 0;
  page.on("request", (request) => {
    if (request.url() === url + "/api/drafts") requests++;
  });
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(stop).toBeEnabled();
  // Let the fake microphone deliver audio before moving the browser clock.
  await page.waitForTimeout(450);
  await page.clock.fastForward(30_001);
  await expect(page.getByRole("heading", { name: "Revisar rascunho" })).toBeFocused();
  expect(requests).toBe(1);
  expect(profiles.get(email).size).toBe(0);
  await page.getByLabel("Descrição").fill("Gasto de voz revisado");
  await page.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByRole("heading", { name: "Gasto de voz revisado" })).toBeVisible();
  expect([...profiles.get(email).values()]).toMatchObject([
    { description: "Gasto de voz revisado", amount: 4290, category: "Café" },
  ]);
  expect(requests).toBe(1);
});

test("protege o preenchimento ao fechar e aceita moeda copiada", async ({ page }) => {
  account = null;
  const email = "preenchimento@example.test";
  accountCategories.set(email, new Set(["Casa"]));
  await page.goto(url);
  await login(page, email);
  const add = page.getByRole("button", { name: "Novo lançamento por voz" });
  await add.click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  const description = editor.getByLabel("Descrição");
  const price = editor.getByLabel("Valor (R$)", { exact: true });
  await description.fill("Gasto fictício");
  await price.fill("R$\u00a01.234,56");
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Casa");

  await page.keyboard.press("Escape");
  const confirm = page.getByRole("dialog", { name: "Descartar preenchimento?" });
  const keepEditing = confirm.getByRole("button", { name: "Continuar editando" });
  await expect(keepEditing).toBeFocused();
  await keepEditing.click();
  await expect(price).toHaveValue("R$\u00a01.234,56");
  await expect(description).toHaveValue("Gasto fictício");
  await expect(editor.getByLabel("Categoria", { exact: true })).toHaveValue("Casa");

  await editor.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Descartar e fechar" }).click();
  await expect(editor).toHaveCount(0);
  await expect(add).toBeFocused();
  expect(profiles.get(email).size).toBe(0);

  await add.click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  await expect(price).toHaveValue("");
  await price.fill("R$\u00a01.234,56");
  await description.fill("Gasto fictício");
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Casa");
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByRole("heading", { name: "Gasto fictício" })).toBeVisible();
  expect([...profiles.get(email).values()][0].amount).toBe(123456);
});

test("o rascunho de voz só substitui o preenchimento se escolhido", async ({ page, context }) => {
  account = null;
  const email = "substituicao@example.test";
  accountCategories.set(email, new Set(["Café"]));
  await page.setViewportSize({ width: 320, height: 700 });
  await context.grantPermissions(["microphone"], { origin: url });
  await page.goto(url);
  await login(page, email);
  let drafts = 0;
  page.on("request", (request) => {
    if (request.url() === url + "/api/drafts") drafts++;
  });
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  const price = page.getByLabel("Valor (R$)", { exact: true });
  await price.fill("21,90");
  await page.getByLabel("Descrição").fill("Preenchimento inicial");

  const recordDraft = async () => {
    await page.getByRole("dialog", { name: "Novo gasto" })
      .getByRole("button", { name: "Registrar por voz" }).click();
    await page.getByRole("button", { name: "Gravar lançamento" }).click();
    const stop = page.getByRole("button", { name: "Parar e interpretar" });
    await expect(stop).toBeEnabled();
    // Allow the fake recording device to supply audio frames before stopping.
    await page.waitForTimeout(450);
    await stop.click();
  };
  const decision = page.getByRole("dialog", { name: "Usar o rascunho da gravação?" });

  await recordDraft();
  const comparison = decision.getByRole("table", { name: "Comparação dos campos" });
  await expect(comparison.getByRole("columnheader", { name: "Preenchimento atual" })).toBeVisible();
  await expect(comparison.getByRole("columnheader", { name: "Rascunho de voz" })).toBeVisible();
  await expect(comparison.getByRole("row", { name: /Valor/ })).toContainText(/21,90.*42,90/);
  await expect(comparison.getByRole("row", { name: /Data/ })).toContainText("15/03/2026");
  await expect(comparison.getByRole("row", { name: /Descrição/ })).toContainText("Preenchimento inicial");
  await expect(comparison.getByRole("row", { name: /Descrição/ })).toContainText("Gasto por voz");
  await expect(comparison.getByRole("row", { name: /Categoria/ })).toContainText("Café");
  await expect(decision.getByRole("heading")).toBeFocused();
  expect(await decision.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const keep = decision.getByRole("button", { name: "Manter meu preenchimento" });
  await page.keyboard.press("Tab");
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(price).toHaveValue("21,90");
  await expect(page.getByLabel("Descrição")).toHaveValue("Preenchimento inicial");

  await recordDraft();
  await decision.getByRole("button", { name: "Usar rascunho" }).click();
  await expect(page.getByRole("heading", { name: "Revisar rascunho" })).toBeFocused();
  await expect(price).toHaveValue("42,90");
  expect(drafts).toBe(2);
  expect(profiles.get(email).size).toBe(0);
  await page.getByRole("button", { name: "Descartar rascunho", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("compara o mês corrente por dias equivalentes e ignora meses futuros", async ({ page }) => {
  account = null;
  const email = "comparacao@example.test";
  const fixtures = [
    ["2026-02-01", 1000],
    ["2026-02-28", 2000],
    ["2026-03-28", 5000],
    ["2026-03-29", 7000],
    ["2026-04-01", 500],
  ];
  profiles.set(email, new Map(fixtures.map(([date, amount]) => [
    date, { id: date, date, description: "Gasto de teste", amount, category: "Casa" },
  ])));
  accountCategories.set(email, new Set(["Casa"]));
  await page.clock.setFixedTime(new Date(2026, 2, 30, 12));
  await page.goto(url);
  await login(page, email);
  const comparison = page.locator(".previous-total");
  await expect(page.locator(".summary > strong")).toContainText("120,00");
  await expect(comparison).toContainText("Até o dia 28");
  await expect(comparison).toContainText("20,00");
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(page.locator(".summary > strong")).toContainText("5,00");
  await expect(comparison).toHaveCount(0);
});

test("busca no histórico ignora acentos e mantém o texto original", async ({ page }) => {
  account = null;
  const email = "busca@example.test";
  profiles.set(email, new Map([
    ["1", { id: "1", date: "2026-03-15", description: "Passagem de ônibus", amount: 600, category: "Transporte" }],
    ["2", { id: "2", date: "2026-03-15", description: "Encomenda", amount: 2000, category: "Decoração" }],
  ]));
  accountCategories.set(email, new Set(["Transporte", "Decoração"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url + "/#historico");
  await login(page, email);
  const search = page.getByRole("searchbox", { name: "Buscar no histórico" });
  for (const query of ["onibus", "ônibus", " ONIBUS "]) {
    await search.fill(query);
    await expect(page.getByRole("heading", { name: "Passagem de ônibus" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Encomenda" })).toHaveCount(0);
  }
  await search.fill("decoracao");
  await expect(page.getByRole("heading", { name: "Encomenda" })).toBeVisible();
  await expect(page.locator(".expense-item").getByText("Decoração", { exact: true })).toBeVisible();
});

test("o Início oculta o título visualmente, remove o card de voz e abre o gravador em um toque", async ({ page }) => {
  account = null;
  const email = "primeiro-gasto@example.test";
  accountCategories.set(email, new Set(["Casa"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);
  await expect(page.locator(".voice-card")).toHaveCount(0);
  const homeHeading = page.getByRole("heading", { level: 1, name: "Meu diário" });
  await expect(homeHeading).toHaveClass("sr-only");

  const add = page.getByRole("button", { name: "Novo lançamento por voz" });
  await expect(add).toBeEnabled();
  await expect(add).toHaveAttribute("data-capture-mode", "voice");
  await add.click();

  const voiceDialog = page.getByRole("dialog", { name: "Registro por voz" });
  await expect(voiceDialog).toBeVisible();
  await expect(voiceDialog.getByRole("button", { name: "Gravar lançamento" })).toBeFocused();
  await expect(voiceDialog.locator(".voice-example")).toBeVisible();
  const manual = voiceDialog.getByRole("button", { name: "Preencher manualmente" });
  await expect(manual).toBeVisible();
  await manual.click();

  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  const price = editor.getByLabel("Valor (R$)", { exact: true });
  await expect(price).toBeFocused();
  await price.fill("15,00");
  await editor.getByLabel("Descrição").fill("Gasto fictício do mês passado");
  await editor.getByLabel("Data", { exact: true }).fill("2026-02-28");
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Casa");
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByText("Gasto confirmado para 28 de fevereiro de 2026.")).toBeVisible();
  await expect(page.locator(".voice-card")).toHaveCount(0);
  await expect(page.getByText("Sem gastos neste período.")).toBeVisible();
  await page.getByRole("button", { name: "Ver no Histórico" }).click();
  await expect(page).toHaveURL(/#historico$/);
  await expect(page.getByRole("heading", { level: 1, name: "Histórico" })).not.toHaveClass("sr-only");
  await expect(page.getByRole("heading", { name: "Gasto fictício do mês passado" })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Buscar no histórico" });
  await search.fill("sem resultado");
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  await price.fill("18,00");
  await editor.getByLabel("Descrição").fill("Gasto fictício de outro dia");
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Casa");
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await page.getByRole("button", { name: "Ver no Histórico" }).click();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("heading", { name: "Gasto fictício de outro dia" })).toBeVisible();
});

test("falha temporária no salvamento mantém campos e devolve o foco à tentativa", async ({ page }) => {
  account = null;
  const email = "repetir-salvamento@example.test";
  accountCategories.set(email, new Set(["Casa"]));
  const requests = [];
  await page.route(url + "/api/expenses", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  await page.goto(url);
  await login(page, email);
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  const price = editor.getByLabel("Valor (R$)", { exact: true });
  await price.fill("21,90");
  await editor.getByLabel("Descrição").fill("Gasto fictício");
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Casa");
  const save = editor.getByRole("button", { name: /Confirmar gasto|Tentar novamente/ });
  await save.click();

  const error = editor.getByRole("alert");
  await expect(error).toContainText(/salvar|salvamento/i);
  await expect(error).toContainText(/mantid|preservad/i);
  await expect(error).not.toContainText("Você pode digitar");
  await expect(price).toHaveValue("21,90");
  await expect(save).toBeFocused();
  expect(profiles.get(email).size).toBe(0);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Gasto fictício" })).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  expect(profiles.get(email).size).toBe(1);
});

test("gerenciar categorias pessoais em Ajustes trata 409 sem derrubar a sessão e respeita offline", async ({ page, context }) => {
  account = null;
  const email = "categorias-ajustes@example.test";
  const expense = {
    id: "cat-1",
    date: "2026-03-15",
    description: "Bilhete único",
    amount: 500,
    category: "Transporte",
  };
  profiles.set(email, new Map([[expense.id, expense]]));
  accountCategories.set(email, new Set(["Transporte"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Ajustes" }).click();
  await expect(page).toHaveURL(/#ajustes$/);
  const section = page.getByRole("region", { name: "Categorias pessoais" });
  await expect(section).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const input = section.getByLabel("Nova categoria");
  const addButton = section.getByRole("button", { name: "Adicionar categoria" });
  await expect(input).toHaveAttribute("maxlength", "80");

  await section.getByRole("button", { name: "Excluir categoria Transporte" }).click();
  await section.getByRole("button", { name: "Sim, excluir" }).click();
  const alert = section.getByRole("alert");
  await expect(alert).toHaveText("Não é possível excluir uma categoria pessoal que possui gastos.");
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
  await expect(section.getByRole("button", { name: "Excluir categoria Transporte" })).toBeVisible();

  await input.fill("Mercado");
  await addButton.click();
  await expect(alert).toHaveCount(0);
  await expect(input).toHaveValue("");
  const listItems = await section.getByRole("listitem").allTextContents();
  expect(listItems).toEqual(["Mercado", "Transporte"]);

  await input.fill("mercado");
  await addButton.click();
  await expect(alert).toHaveText("Essa categoria pessoal já existe.");
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();

  await section.getByRole("button", { name: "Excluir categoria Mercado" }).click();
  await section.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(alert).toHaveCount(0);
  await expect(section.getByRole("button", { name: "Excluir categoria Mercado" })).toHaveCount(0);
  expect(await section.getByRole("listitem").allTextContents()).toEqual(["Transporte"]);

  await context.setOffline(true);
  await expect(input).toBeDisabled();
  await expect(addButton).toBeDisabled();
  await expect(section.getByRole("button", { name: "Excluir categoria Transporte" })).toBeDisabled();
  await context.setOffline(false);
  await expect(input).toBeEnabled();
  await expect(addButton).toBeEnabled();

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);
  await expect(section).toBeVisible();
});

test("editor exige categoria cadastrada, orienta quando vazio e trata rascunho de voz sem categoria", async ({ page, context }) => {
  account = null;
  const email = "categorias-editor@example.test";
  await context.grantPermissions(["microphone"], { origin: url });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  const select = editor.getByLabel("Categoria", { exact: true });
  await expect(select).toBeDisabled();
  await expect(editor.getByText("Cadastre uma categoria pessoal antes de registrar lançamentos.")).toBeVisible();
  await editor.getByRole("button", { name: "Gerenciar categorias" }).click();
  await expect(editor).toHaveCount(0);
  await expect(page).toHaveURL(/#ajustes$/);
  await expect(page.getByRole("main")).toBeFocused();

  const settings = page.getByRole("region", { name: "Categorias pessoais" });
  await settings.getByLabel("Nova categoria").fill("Alimentação");
  await settings.getByRole("button", { name: "Adicionar categoria" }).click();
  await expect(settings.getByText("Alimentação", { exact: true })).toBeVisible();
  await settings.getByLabel("Nova categoria").fill("Lazer");
  await settings.getByRole("button", { name: "Adicionar categoria" }).click();
  await expect(settings.getByText("Lazer", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog", { name: "Registro por voz" })
    .getByRole("button", { name: "Preencher manualmente" }).click();
  await expect(editor.getByRole("button", { name: "Gerenciar categorias" })).toHaveCount(0);
  await expect(select).toBeEnabled();
  const lazerChip = editor.getByRole("group", { name: "Categorias pessoais" }).getByRole("button", { name: "Lazer" });
  await lazerChip.click();
  await expect(lazerChip).toHaveAttribute("aria-pressed", "true");
  await expect(select).toHaveValue("Lazer");
  await editor.getByLabel("Valor (R$)", { exact: true }).fill("35,00");
  await editor.getByLabel("Descrição").fill("Cinema de sábado");
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(editor).toHaveCount(0);
  await page.getByRole("button", { name: "Início" }).click();
  await expect(page.getByRole("heading", { name: "Cinema de sábado" })).toBeVisible();

  let draftPayload = { description: "Café coado", amount: 1200, date: "2026-03-15", category: null };
  await page.route(url + "/api/drafts", (route) => route.fulfill({ json: draftPayload }));
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(stop).toBeEnabled();
  await page.waitForTimeout(450);
  await stop.click();

  const review = page.getByRole("dialog", { name: "Revisar rascunho" });
  const reviewSelect = review.getByLabel("Categoria", { exact: true });
  await expect(reviewSelect).toHaveValue("");
  await expect(review.getByText("Selecione uma categoria pessoal para confirmar este rascunho.")).toBeVisible();
  await review.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(reviewSelect).toHaveAttribute("aria-invalid", "true");
  await review.getByRole("button", { name: "Pix" }).click();
  await reviewSelect.selectOption("Alimentação");
  await review.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(review).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Café coado" })).toBeVisible();

  draftPayload = { description: "Livro técnico", amount: 5500, date: "2026-03-15", category: "Educação" };
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  await expect(stop).toBeEnabled();
  await page.waitForTimeout(450);
  await stop.click();

  await expect(reviewSelect).toHaveValue("");
  await expect(review.getByText("Selecione uma categoria pessoal para confirmar este rascunho.")).toBeVisible();
  await page.route(url + "/api/expenses", (route) => route.fulfill({
    status: 400,
    json: {},
    headers: { "X-Budgeting-Error": "category-not-found" },
  }), { times: 1 });
  await review.getByRole("button", { name: "Pix" }).click();
  await reviewSelect.selectOption("Lazer");
  await review.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(review.getByRole("alert")).toHaveText("Selecione uma categoria pessoal cadastrada.");
  await review.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(review).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Livro técnico" })).toBeVisible();
});

test("voz desativada abre direto o editor manual sem microfone nos pontos de entrada", async ({
  page,
  context,
}) => {
  account = null;
  voiceEnabled = false;
  const email = "voz-desativada@example.test";
  accountCategories.set(email, new Set(["Transporte"]));
  await spyMicrophone(page, context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  const voiceDisabledText = "O registro por voz está desativado neste ambiente. Preencha o lançamento manualmente.";
  const add = page.getByRole("button", { name: "Novo lançamento" });
  await expect(page.locator(".voice-card")).toHaveCount(0);
  await expect(add).toBeEnabled();
  await expect(add).toHaveAttribute("data-capture-mode", "manual");
  await expect(page.getByRole("button", { name: "Registrar por voz" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await add.click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  const price = editor.getByLabel("Valor (R$)", { exact: true });
  await expect(editor).toBeVisible();
  await expect(price).toBeFocused();
  await expect(editor.getByRole("button", { name: "Preencher manualmente" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Gravar lançamento" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Registrar por voz" })).toHaveCount(0);
  await expect(editor.getByRole("status")).toHaveCount(0);
  await price.fill("12,50");
  await editor.getByLabel("Descrição").fill("Passagem manual");
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Transporte");
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Passagem manual" })).toBeVisible();
  await expect(page.locator(".voice-card")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Registrar por voz" })).toHaveCount(0);

  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.getByRole("button", { name: "Novo lançamento" })).toHaveAttribute("data-capture-mode", "manual");
  }
  await page.setViewportSize({ width: 390, height: 844 });

  await add.click();
  await expect(editor).toBeVisible();
  await expect(price).toBeFocused();
  await expect(editor.getByRole("button", { name: "Preencher manualmente" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Registrar por voz" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(add).toBeFocused();

  await page.goto(url + "/?acao=gravar");
  await expect(page).toHaveURL(url + "/");
  await expect(editor).toBeVisible();
  const statusNotice = editor.getByRole("status");
  await expect(statusNotice).toHaveText(voiceDisabledText);
  await expect(price).toBeFocused();
  await expect(editor.getByRole("button", { name: "Gravar lançamento" })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Registrar por voz" })).toHaveCount(0);
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => window.captureStarts)).toBe(0);

  await editor.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => window.captureStarts)).toBe(0);
  expect(profiles.get(email).size).toBe(1);
});

test("reconexão após atalho offline redireciona para o editor manual quando a voz está desativada", async ({
  page,
  context,
}) => {
  voiceEnabled = false;
  await spyMicrophone(page, context);
  await page.setViewportSize({ width: 390, height: 844 });
  await synchronizedDiary(page);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.goto(url + "/?acao=gravar");
  const voiceDialog = page.getByRole("dialog", { name: "Registro por voz" });
  await expect(voiceDialog).toBeVisible();
  await expect(voiceDialog.getByRole("button", { name: "Gravar lançamento", exact: true })).toBeDisabled();
  expect(await page.evaluate(() => window.captureStarts)).toBe(0);

  const sessionCheck = page.waitForResponse((response) => response.url() === url + "/api/session");
  await context.setOffline(false);
  expect((await sessionCheck).status()).toBe(200);

  const manualEditor = page.getByRole("dialog", { name: "Novo gasto" });
  await expect(manualEditor).toBeVisible();
  await expect(manualEditor.getByRole("button", { name: "Confirmar gasto" })).toBeEnabled();
  await expect(manualEditor.getByRole("status")).toHaveText(
    "O registro por voz está desativado neste ambiente. Preencha o lançamento manualmente.",
  );
  await expect(manualEditor.getByLabel("Valor (R$)", { exact: true })).toBeFocused();
  await expect(manualEditor.getByRole("button", { name: "Gravar lançamento" })).toHaveCount(0);
  await expect(manualEditor.getByRole("button", { name: "Registrar por voz" })).toHaveCount(0);
  expect(await page.evaluate(() => window.captureStarts)).toBe(0);

  await page.keyboard.press("Escape");
  await expect(manualEditor).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("instalação da PWA no Android exibe o botão em Ajustes e na barra lateral desktop e oculta após aceitar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await synchronizedDiary(page);

  await page.getByRole("button", { name: "Ajustes" }).click();
  await expect(page.getByRole("button", { name: "Adicionar à tela inicial" })).toHaveCount(0);

  const prevented = await page.evaluate(() => {
    window.installPromptCalls = 0;
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => { window.installPromptCalls++; };
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);

  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const main = page.getByRole("main");
  const settingsInstall = main.getByRole("button", { name: "Adicionar à tela inicial" });
  const sidebarInstall = nav.getByRole("button", { name: "Adicionar à tela inicial" });

  await expect(settingsInstall).toBeVisible();
  await expect(sidebarInstall).toBeHidden();
  expect(await nav.locator("button:visible").count()).toBe(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(sidebarInstall).toBeVisible();
  await expect(settingsInstall).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1280);

  await sidebarInstall.click();
  await expect.poll(() => page.evaluate(() => window.installPromptCalls)).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(page.getByRole("button", { name: "Adicionar à tela inicial" })).toHaveCount(0);
  await expect(main.getByRole("heading", { name: "Aplicativo" })).toHaveCount(0);
});

test("instalação da PWA no iOS abre diálogo com instruções e restaura o foco ao fechar", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "userAgent", {
      get: () =>
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => false });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await synchronizedDiary(page);

  await page.getByRole("button", { name: "Ajustes" }).click();
  const installButton = page.getByRole("main").getByRole("button", { name: "Adicionar à tela inicial" });
  await expect(installButton).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await installButton.click();
  const dialog = page.getByRole("dialog", { name: "Adicionar à tela inicial" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Compartilhar");
  await expect(dialog).toContainText("Adicionar à Tela de Início");
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(installButton).toBeFocused();

  await installButton.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(installButton).toBeFocused();
});

test("PWA já instalada em modo standalone não exibe o botão de instalação", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      if (query === "(display-mode: standalone)") {
        return {
          matches: true,
          media: query,
          onchange: null,
          addEventListener() {},
          removeEventListener() {},
          addListener() {},
          removeListener() {},
          dispatchEvent() { return false; },
        };
      }
      return originalMatchMedia(query);
    };
    Object.defineProperty(Navigator.prototype, "userAgent", {
      get: () =>
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    });
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await synchronizedDiary(page);

  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    event.prompt = async () => {};
    event.userChoice = Promise.resolve({ outcome: "accepted" });
    window.dispatchEvent(event);
  });
  await expect(page.getByRole("button", { name: "Adicionar à tela inicial" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Aplicativo" })).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 844 });
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav.getByRole("button", { name: "Adicionar à tela inicial" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Adicionar à tela inicial" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Aplicativo" })).toHaveCount(0);
});

async function fillInviteForm(page, email, password, confirmPassword = password) {
  await page.getByLabel("E-mail").evaluate((field, value) => { field.value = value; }, email);
  await page.getByLabel("Senha", { exact: true }).evaluate((field, value) => { field.value = value; }, password);
  await page.getByLabel("Confirmar senha").evaluate((field, value) => { field.value = value; }, confirmPassword);
}

test("convite na hash limpa a URL e exibe Criar conta", async ({ page }) => {
  await page.goto(url + "/#convite=tok123");
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe("");
  await expect(page).toHaveURL(url + "/");
  await expect(page.getByRole("button", { name: "Já tenho conta" })).toBeVisible();
});

test("convite com senhas diferentes mostra erro sem enviar resgate", async ({ page }) => {
  let redeemCalls = 0;
  page.on("request", (request) => {
    if (request.url() === url + "/api/invites/redeem") redeemCalls++;
  });
  await page.goto(url + "/#convite=tok123");
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  await fillInviteForm(page, "convidada-divergente@example.test", "senha-ficticia-1", "senha-ficticia-2");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("alert")).toHaveText("As senhas não conferem.");
  expect(redeemCalls).toBe(0);
});

test("convite válido envia resgate com CSRF e autentica automaticamente", async ({ page }) => {
  const email = "convidada-nova@example.test";
  const password = "senha-ficticia-12";
  validInvites.add("tok123");
  profiles.delete(email);
  accountCategories.delete(email);

  await page.goto(url + "/#convite=tok123");
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  expect(await page.evaluate(() => location.hash)).toBe("");
  await fillInviteForm(page, email, password);

  const redeemed = page.waitForResponse((response) =>
    response.url() === url + "/api/invites/redeem" && response.status() === 201,
  );
  await page.getByRole("button", { name: "Criar conta" }).click();
  await redeemed;

  expect(lastInviteRedeem).toEqual({
    csrf: "fixture",
    body: { token: "tok123", email, password },
  });
  await expect(page.getByRole("heading", { name: "Meu diário" })).toHaveClass("sr-only");
  expect(account).toBe(email);
});

test("convite inválido exibe mensagem amigável e mantém acesso ao login", async ({ page }) => {
  await page.goto(url + "/#convite=invalido");
  await expect(page.getByRole("heading", { name: "Criar conta" })).toBeVisible();
  await fillInviteForm(page, "convidada-invalida@example.test", "senha-ficticia-12");

  const rejected = page.waitForResponse((response) =>
    response.url() === url + "/api/invites/redeem" && response.status() === 400,
  );
  await page.getByRole("button", { name: "Criar conta" }).click();
  expect((await rejected).headers()["x-budgeting-error"]).toBe("invite-invalid");
  await expect(page.getByRole("alert")).toHaveText(
    "Este link de convite é inválido, expirou ou já foi usado.",
  );
  const existingAccount = page.getByRole("button", { name: "Já tenho conta" });
  await expect(existingAccount).toBeVisible();
  await existingAccount.click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
});

test("usuário autenticado que abre link de convite permanece no diário sem resgatar", async ({ page }) => {
  const { saved, email } = await synchronizedDiary(page);
  let redeemCalls = 0;
  page.on("request", (request) => {
    if (request.url() === url + "/api/invites/redeem") redeemCalls++;
  });

  await page.goto(url + "/#convite=tok123");
  await expect(page.getByRole("heading", { name: "Meu diário" })).toHaveClass("sr-only");
  await expect(saved).toBeVisible();
  await expect(page.getByRole("heading", { name: "Criar conta" })).toHaveCount(0);
  expect(await page.evaluate(() => location.hash)).toBe("");
  expect(redeemCalls).toBe(0);
  expect(account).toBe(email);
});

test("parcelamento manual cria parcelas mensais, exibe badge e não estoura mobile 390px", async ({ page }) => {
  account = null;
  const email = "parcelado-manual@example.test";
  profiles.set(email, new Map());
  accountCategories.set(email, new Set(["Educação"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Preencher manualmente" }).click();
  await page.getByLabel("Valor (R$)", { exact: true }).fill("300,00");
  await page.getByLabel("Data", { exact: true }).fill("2026-03-15");
  await page.getByLabel("Descrição", { exact: true }).fill("Curso fictício");
  await page.getByRole("button", { name: "Crédito" }).click();
  await page.getByLabel("Parcelas", { exact: true }).fill("3");
  await page.getByLabel("Categoria", { exact: true }).selectOption("Educação");

  await expect(page.locator(".editor-installment-preview")).toHaveText(
    "3 parcelas de R$ 100,00 · mar/2026 a mai/2026",
  );
  const dialogOverflow = await page.getByRole("dialog").evaluate(
    (el) => el.scrollWidth > el.clientWidth,
  );
  expect(dialogOverflow).toBe(false);

  const confirm = page.getByRole("button", { name: "Confirmar 3 parcelas" });
  await expect(confirm).toBeVisible();
  await confirm.click();

  await expect(page.getByText("Gasto parcelado em 3x confirmado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Curso fictício" })).toBeVisible();
  await expect(page.locator(".expense-installment", { hasText: "Parcela 1 de 3" })).toContainText("1/3");
  await expect(page.locator(".expense-amount").first()).toContainText("100,00");

  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(pageOverflow).toBe(false);

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(page.getByRole("heading", { name: "Curso fictício" })).toBeVisible();
  await expect(page.locator(".expense-installment", { hasText: "Parcela 2 de 3" })).toContainText("2/3");
  await expect(page.locator(".summary > strong").or(page.locator(".expense-amount")).first()).toContainText("100,00");
});

test("rascunho de voz com parcelas preenche o formulário e cria o parcelamento", async ({ page, context }) => {
  account = null;
  const email = "parcelado-voz@example.test";
  profiles.set(email, new Map());
  accountCategories.set(email, new Set(["Educação"]));
  await context.grantPermissions(["microphone"], { origin: url });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.route(url + "/api/drafts", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        description: "Notebook parcelado",
        amount: 10000,
        date: "2026-03-15",
        category: "Educação",
        installments: 3,
      }),
    }),
  );

  await page.goto(url);
  await login(page, email);
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await expect(page.getByRole("dialog", { name: "Registro por voz" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gravar lançamento" })).toBeFocused();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(stop).toBeEnabled();
  await page.waitForTimeout(450);
  await stop.click();

  await expect(page.getByRole("heading", { name: "Revisar rascunho" })).toBeVisible();
  await expect(page.getByLabel("Parcelas", { exact: true })).toHaveValue("3");
  await expect(page.locator(".editor-installment-preview")).toHaveText(
    "1ª de R$ 33,34 e 2 de R$ 33,33 · mar/2026 a mai/2026",
  );
  await page.getByRole("button", { name: "Confirmar 3 parcelas" }).click();
  await expect(page.locator(".expense-installment", { hasText: "Parcela 1 de 3" })).toContainText("1/3");
  await expect(page.locator(".expense-amount").first()).toContainText("33,34");

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(page.locator(".expense-installment", { hasText: "Parcela 2 de 3" })).toContainText("2/3");
  await expect(page.locator(".expense-amount").first()).toContainText("33,33");
});

test("edição individual de parcela preserva badge e aviso; exclusão permite só esta ou todas", async ({ page }) => {
  account = null;
  const email = "parcelado-editar-excluir@example.test";
  const groupId = "00000000-0000-4000-8000-000000000048";
  profiles.set(
    email,
    new Map([
      ["p1", {
        id: "p1", description: "Bicicleta", amount: 15000, date: "2026-03-15", category: "Lazer",
        installmentGroup: groupId, installmentNumber: 1, installmentTotal: 3,
      }],
      ["p2", {
        id: "p2", description: "Bicicleta", amount: 15000, date: "2026-04-15", category: "Lazer",
        installmentGroup: groupId, installmentNumber: 2, installmentTotal: 3,
      }],
      ["p3", {
        id: "p3", description: "Bicicleta", amount: 15000, date: "2026-05-15", category: "Lazer",
        installmentGroup: groupId, installmentNumber: 3, installmentTotal: 3,
      }],
    ]),
  );
  accountCategories.set(email, new Set(["Lazer"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await page.getByRole("button", { name: "Bicicleta" }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel("Parcelas", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Crédito" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Pix" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Débito" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Dinheiro" })).toBeDisabled();
  await expect(page.locator(".editor-installment-note")).toHaveText(
    "Parcela 1/3 — alterações valem apenas para esta parcela.",
  );
  await page.getByLabel("Descrição", { exact: true }).fill("Bicicleta parcela 1");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("heading", { name: "Bicicleta parcela 1" })).toBeVisible();
  await expect(page.locator(".expense-installment", { hasText: "Parcela 1 de 3" })).toContainText("1/3");

  await page.getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByText("Excluir esta parcela ou todo o parcelamento?")).toBeVisible();
  await expect(page.getByRole("button", { name: "Excluir todas (3)" })).toBeVisible();
  await page.getByRole("button", { name: "Excluir só esta" }).click();
  await expect(page.getByText("Parcela excluída.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bicicleta parcela 1" })).toHaveCount(0);

  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(page.getByRole("heading", { name: "Bicicleta" })).toBeVisible();
  await expect(page.locator(".expense-installment", { hasText: "Parcela 2 de 3" })).toContainText("2/3");

  await page.getByRole("button", { name: "Bicicleta" }).click();
  await page.getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByRole("button", { name: "Excluir todas (2)" })).toBeVisible();
  await page.getByRole("button", { name: "Excluir todas (2)" }).click();
  await expect(page.getByText("Parcelamento excluído.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bicicleta" })).toHaveCount(0);

  await page.getByRole("button", { name: "Próximo mês" }).click();
  await expect(page.getByRole("heading", { name: "Bicicleta" })).toHaveCount(0);
});

test("forma de pagamento controla parcelas, exige seleção e detecta na descrição sem sobrescrever clique manual", async ({ page }) => {
  account = null;
  const email = "pagamento-editor@example.test";
  profiles.set(email, new Map());
  accountCategories.set(email, new Set(["Casa"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Preencher manualmente" }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });

  await expect(editor.getByLabel("Parcelas", { exact: true })).toHaveCount(0);
  await editor.getByLabel("Valor (R$)", { exact: true }).fill("300,00");
  await editor.getByLabel("Descrição", { exact: true }).fill("Compra teste");
  await editor.getByLabel("Categoria", { exact: true }).selectOption("Casa");
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(editor.locator("#editor-payment-method")).toHaveAttribute("data-invalid", "true");
  await expect(editor.getByText("Selecione a forma de pagamento.")).toBeVisible();

  await editor.getByRole("button", { name: "Pix" }).click();
  await expect(editor.getByLabel("Parcelas", { exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Crédito" }).click();
  const parcelas = editor.getByLabel("Parcelas", { exact: true });
  await expect(parcelas).toHaveValue("1");
  await parcelas.fill("3");
  await expect(editor.getByRole("button", { name: "Confirmar 3 parcelas" })).toBeVisible();

  await editor.getByRole("button", { name: "Pix" }).click();
  await expect(parcelas).toHaveCount(0);
  await expect(editor.getByRole("button", { name: "Confirmar gasto" })).toBeVisible();
  await editor.getByRole("button", { name: "Crédito" }).click();
  await expect(parcelas).toHaveValue("1");

  await editor.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Descartar e fechar" }).click();

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Preencher manualmente" }).click();
  const desc = editor.getByLabel("Descrição", { exact: true });
  await desc.fill("Café no pix");
  await expect(editor.getByRole("button", { name: "Pix" })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByText("Reconhecido pela descrição: Pix")).toBeVisible();

  await desc.fill("Café");
  await expect(editor.getByRole("button", { name: "Pix" })).toHaveAttribute("aria-pressed", "false");
  await expect(editor.getByText("Reconhecido pela descrição:", { exact: false })).toHaveCount(0);

  await desc.fill("Compra no crédito");
  await expect(editor.getByRole("button", { name: "Crédito" })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByLabel("Parcelas", { exact: true })).toBeVisible();

  await editor.getByRole("button", { name: "Débito" }).click();
  await expect(editor.getByRole("button", { name: "Débito" })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByLabel("Parcelas", { exact: true })).toHaveCount(0);
  await desc.fill("Compra no pix");
  await expect(editor.getByRole("button", { name: "Débito" })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByText("Reconhecido pela descrição:", { exact: false })).toHaveCount(0);
});

test("edição de gasto antigo sem pagamento converte à vista em parcelado e trava parcela legada", async ({ page }) => {
  account = null;
  const email = "edicao-legado@example.test";
  profiles.set(
    email,
    new Map([
      ["old-1", {
        id: "old-1",
        description: "Geladeira antiga",
        amount: 120000,
        date: "2026-03-10",
        category: "Casa",
      }],
      ["leg-1", {
        id: "leg-1",
        description: "Sofá legado",
        amount: 50000,
        date: "2026-03-15",
        category: "Casa",
        installmentGroup: "g-leg",
        installmentNumber: 1,
        installmentTotal: 2,
      }],
    ]),
  );
  accountCategories.set(email, new Set(["Casa"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const sofaRow = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Sofá legado" }) });
  await sofaRow.getByRole("button", { name: "Sofá legado" }).click();
  await sofaRow.getByRole("button", { name: "Editar" }).click();
  const editor = page.getByRole("dialog", { name: "Editar gasto" });
  await expect(editor.getByRole("button", { name: "Crédito" })).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByRole("button", { name: "Pix" })).toBeDisabled();
  await expect(editor.getByRole("button", { name: "Débito" })).toBeDisabled();
  await expect(editor.getByRole("button", { name: "Dinheiro" })).toBeDisabled();
  await expect(editor.getByLabel("Parcelas", { exact: true })).toHaveCount(0);
  await editor.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(sofaRow.locator(".expense-payment")).toHaveText("Crédito");

  const geladeiraRow = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Geladeira antiga" }) });
  await geladeiraRow.getByRole("button", { name: "Geladeira antiga" }).click();
  await geladeiraRow.getByRole("button", { name: "Editar" }).click();
  await editor.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(editor.getByText("Selecione a forma de pagamento.")).toBeVisible();

  await editor.getByRole("button", { name: "Crédito" }).click();
  await editor.getByLabel("Parcelas", { exact: true }).fill("4");
  await expect(editor.locator(".editor-installment-convert")).toHaveText(
    "Este gasto será convertido em 4 parcelas no crédito.",
  );
  await editor.getByRole("button", { name: "Salvar em 4 parcelas" }).click();

  await expect(page.getByText("Gasto parcelado em 4x salvo.")).toBeVisible();
  const convertedRow = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Geladeira antiga" }) });
  await expect(convertedRow.locator(".expense-payment")).toHaveText("Crédito");
  await expect(convertedRow.locator(".expense-installment", { hasText: "Parcela 1 de 4" })).toContainText("1/4");
  await expect(convertedRow.locator(".expense-amount")).toContainText("300,00");
});

test("rascunhos de voz tratam Pix, Crédito, pagamento ausente e comparação", async ({ page, context }) => {
  account = null;
  const email = "voz-pagamento@example.test";
  profiles.set(email, new Map());
  accountCategories.set(email, new Set(["Café", "Casa"]));
  await context.grantPermissions(["microphone"], { origin: url });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));

  let draftPayload = { description: "Lanche rápido", amount: 1500, date: "2026-03-15", category: "Café", paymentMethod: null };
  await page.route(url + "/api/drafts", (route) => route.fulfill({ json: draftPayload }));

  await page.goto(url);
  await login(page, email);
  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(stop).toBeEnabled();
  await page.waitForTimeout(450);
  await stop.click();

  const review = page.getByRole("dialog", { name: "Revisar rascunho" });
  await expect(review.locator(".editor-draft")).toContainText("Selecione a forma de pagamento");
  await review.getByRole("button", { name: "Pix" }).click();
  await review.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByRole("heading", { name: "Lanche rápido" })).toBeVisible();

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Preencher manualmente" }).click();
  const manual = page.getByRole("dialog", { name: "Novo gasto" });
  await manual.getByLabel("Descrição", { exact: true }).fill("TV");
  await manual.getByRole("button", { name: "Débito" }).click();

  draftPayload = { description: "TV nova", amount: 200000, date: "2026-03-15", category: "Casa", paymentMethod: null, installments: 4 };
  await manual.getByRole("button", { name: "Registrar por voz" }).click();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  await expect(stop).toBeEnabled();
  await page.waitForTimeout(450);
  await stop.click();

  const replace = page.getByRole("dialog", { name: "Usar o rascunho da gravação?" });
  await expect(replace).toContainText("Forma de pagamento");
  await expect(replace).toContainText("Débito");
  await expect(replace).toContainText("Crédito");
  await replace.getByRole("button", { name: "Usar rascunho" }).click();

  await expect(review.getByRole("button", { name: "Crédito" })).toHaveAttribute("aria-pressed", "true");
  await expect(review.getByLabel("Parcelas", { exact: true })).toHaveValue("4");
  await review.getByRole("button", { name: "Confirmar 4 parcelas" }).click();
  await expect(page.getByText("Gasto parcelado em 4x confirmado.")).toBeVisible();
});

test("histórico exibe selos de pagamento e busca por pagamento", async ({ page }) => {
  account = null;
  const email = "busca-pagamento@example.test";
  profiles.set(
    email,
    new Map([
      ["e1", { id: "e1", description: "Padaria", amount: 1200, date: "2026-03-15", category: "Café", paymentMethod: "pix" }],
      ["e2", { id: "e2", description: "Livraria", amount: 8900, date: "2026-03-15", category: "Lazer", paymentMethod: "credit" }],
      ["e3", { id: "e3", description: "Feira", amount: 3500, date: "2026-03-15", category: "Mercado", paymentMethod: "cash" }],
    ]),
  );
  accountCategories.set(email, new Set(["Café", "Lazer", "Mercado"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Buscar no histórico" });
  await expect(search).toHaveAttribute("placeholder", "Descrição, categoria ou pagamento");
  await expect(page.locator(".expense-payment")).toHaveText(["Dinheiro", "Crédito", "Pix"]);

  await search.fill("credito");
  await expect(page.getByRole("heading", { name: "Livraria" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Padaria" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Feira" })).toHaveCount(0);

  await search.fill("dinheiro");
  await expect(page.getByRole("heading", { name: "Feira" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Livraria" })).toHaveCount(0);
});

test("Por categoria alterna Donut e Barras SVG por ícone único, agrupa Outras e não estoura 390px", async ({ page }) => {
  account = null;
  const email = "graficos-categoria@example.test";
  const date = "2026-03-15";
  const fixtures = [
    ["Alimentação", 7000],
    ["Casa", 6000],
    ["Transporte", 5000],
    ["Lazer", 4000],
    ["Saúde", 3000],
    ["Café", 2000],
    ["Oficina", 1000],
  ];
  profiles.set(
    email,
    new Map(
      fixtures.map(([category, amount], index) => [
        `cat-${index}`,
        { id: `cat-${index}`, description: `Despesa de ${category}`, amount, date, category },
      ]),
    ),
  );
  accountCategories.set(email, new Set(fixtures.map(([category]) => category)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  const section = page.getByRole("region", { name: "Por categoria" });
  const toggle = section.getByRole("button", { name: "Alternar para gráfico de barras" });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(section).not.toContainText("Donut");
  await expect(section).not.toContainText("Torres");

  const toggleBox = await toggle.boundingBox();
  expect(toggleBox.width).toBeGreaterThanOrEqual(44);
  expect(toggleBox.height).toBeGreaterThanOrEqual(44);

  await expect(section.locator(".category-donut-svg")).toBeVisible();
  await expect(section.locator(".category-donut-center")).toContainText("7");
  await expect(section.locator(".category-donut-center")).toContainText("categorias");
  await expect(section.locator("[style]")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await toggle.click();
  const toDonut = section.getByRole("button", { name: "Alternar para gráfico circular" });
  await expect(toDonut).toHaveAttribute("aria-pressed", "true");
  await expect(section.locator(".category-bars-svg")).toBeVisible();
  await expect(section.locator(".bar-column")).toHaveCount(6);
  const barLabels = await section.locator(".bar-category-label").allTextContents();
  expect(barLabels).toContain("Casa");
  expect(barLabels).toContain("Lazer");
  expect(barLabels).toContain("Outras");
  const barAmounts = await section.locator(".bar-amount-label").allTextContents();
  for (const label of barAmounts) {
    expect(label).toContain("R$");
  }
  await expect(section.locator("[style]")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const otherToggle = section.locator(".legend-other-toggle");
  await expect(otherToggle).toHaveAttribute("aria-expanded", "false");
  await expect(otherToggle).toContainText("Outras (2 categorias)");
  await otherToggle.click();
  await expect(otherToggle).toHaveAttribute("aria-expanded", "true");

  const office = section.getByRole("button", { name: /Filtrar gastos recentes por Oficina/ });
  await expect(office).toBeVisible();
  await office.click();
  await expect(office).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Despesa de Oficina" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Despesa de Casa" })).toHaveCount(0);
});

test("gráfico de evolução no Histórico exibe 1 linha total, responde a teclado/clique e cabe em 390px com 16 dias", async ({ page }) => {
  account = null;
  const email = "evolucao-historico@example.test";
  const entries = new Map();
  for (let day = 1; day <= 16; day++) {
    const padded = String(day).padStart(2, "0");
    const category = day % 2 === 0 ? "Transporte" : "Alimentação";
    entries.set(`d-${day}`, {
      id: `d-${day}`,
      description: `Gasto dia ${day}`,
      amount: day * 1000,
      date: `2026-03-${padded}`,
      category,
    });
  }
  profiles.set(email, entries);
  accountCategories.set(email, new Set(["Alimentação", "Transporte"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 16, 12));
  await page.goto(url + "/#historico");
  await login(page, email);

  const chart = page.getByRole("region", { name: "Evolução no período" });
  await expect(chart).toBeVisible();
  await expect(chart.locator(".evolution-line")).toHaveCount(1);
  await expect(chart.locator(".evolution-legend")).toHaveCount(0);
  await expect(chart.locator("[style]")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const readout = chart.locator(".evolution-readout");
  await expect(readout).toContainText("16/03");
  await expect(readout).toContainText("Total");
  await expect(readout).toContainText("160,00");

  const firstPoint = chart.getByRole("button", { name: /Total, 01\/03\/2026: R\$\s*10,00/ });
  await firstPoint.focus();
  await page.keyboard.press("Enter");
  await expect(readout).toContainText("01/03");
  await expect(readout).toContainText("10,00");

  const midPoint = chart.getByRole("button", { name: /Total, 08\/03\/2026: R\$\s*80,00/ });
  await midPoint.click();
  await expect(readout).toContainText("08/03");
  await expect(readout).toContainText("80,00");

  await page.getByRole("group", { name: "Filtrar por categoria" })
    .getByRole("button", { name: "Transporte" }).click();

  await expect(chart.locator(".evolution-line")).toHaveCount(1);
  await expect(chart.locator(".evolution-legend")).toContainText("Transporte");
  await expect(readout).toContainText("Transporte");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("ícones SVG de categoria no Histórico usam data-tone e zero atributo style inline no DOM", async ({ page }) => {
  account = null;
  const email = "icones-historico@example.test";
  profiles.set(
    email,
    new Map([
      ["h1", { id: "h1", description: "Expresso da tarde", amount: 950, date: "2026-03-15", category: "Café", paymentMethod: "pix" }],
      ["h2", { id: "h2", description: "Corrida até o centro", amount: 2400, date: "2026-03-15", category: "Transporte", paymentMethod: "debit" }],
    ]),
  );
  accountCategories.set(email, new Set(["Café", "Transporte"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await expect(page.locator("[style]")).toHaveCount(0);
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const icons = page.locator(".expense-icon");
  await expect(icons).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const tone = await icons.nth(i).getAttribute("data-tone");
    expect(tone).toMatch(/^[0-7]$/);
    await expect(icons.nth(i).locator("svg[data-icon]")).toHaveCount(1);
  }
  await expect(page.locator(".expense-item", { hasText: "Expresso da tarde" }).locator(".expense-icon svg")).toHaveAttribute("data-icon", "coffee");
  await expect(page.locator(".expense-item", { hasText: "Corrida até o centro" }).locator(".expense-icon svg")).toHaveAttribute("data-icon", "car");
  await expect(page.locator("[style]")).toHaveCount(0);
});

test("Ajustes cria categoria com ícone automático e permite trocar o ícone manualmente refletindo no Histórico", async ({ page }) => {
  account = null;
  const email = "ajustes-icones@example.test";
  profiles.set(
    email,
    new Map([
      ["a1", { id: "a1", description: "Ração mensal", amount: 12000, date: "2026-03-15", category: "Cuidados do Rex", paymentMethod: "pix" }],
    ]),
  );
  accountCategories.set(email, new Set(["Cuidados do Rex"]));
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByLabel("Nova categoria").fill("Padaria");
  await page.getByRole("button", { name: "Adicionar categoria" }).click();
  await expect(page.locator(".categories-status")).toContainText('Categoria "Padaria" adicionada com ícone Café e padaria.');
  await expect(page.getByRole("button", { name: "Alterar ícone da categoria Padaria" }).locator("svg")).toHaveAttribute("data-icon", "coffee");

  const trigger = page.getByRole("button", { name: "Alterar ícone da categoria Cuidados do Rex" });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger.locator("svg")).toHaveAttribute("data-icon", "tag");
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");

  const picker = page.getByRole("group", { name: "Escolher ícone para Cuidados do Rex" });
  await expect(picker.locator(".category-icon-option")).toHaveCount(30);
  const putIcon = page.waitForResponse((response) =>
    response.request().method() === "PUT" && response.url().includes("/api/categories/"),
  );
  await picker.getByRole("button", { name: "Pets" }).click();
  expect((await putIcon).status()).toBe(200);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger.locator("svg")).toHaveAttribute("data-icon", "paw");
  await expect(page.locator(".categories-status")).toContainText('Ícone de "Cuidados do Rex" alterado para Pets.');

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.locator(".expense-item", { hasText: "Ração mensal" }).locator(".expense-icon svg")).toHaveAttribute("data-icon", "paw");
  await expect(page.locator("[style]")).toHaveCount(0);
});

test("confirmação de Sair cancela mantendo sessão e confirma encerramento inclusive offline", async ({ page, context }) => {
  await synchronizedDiary(page);
  await page.getByRole("button", { name: "Ajustes" }).click();

  const signOut = page.getByRole("button", { name: "Sair", exact: true });
  await signOut.click();
  await expect(page.getByText("Sair da conta e remover a cópia offline?")).toBeVisible();
  const cancel = page.getByRole("button", { name: "Cancelar" });
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(signOut).toBeVisible();
  await expect(signOut).toBeFocused();
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
  await expect(page.getByLabel("Nova categoria")).toBeDisabled();
  await expect(signOut).toBeEnabled();
  await signOut.click();
  const confirm = page.getByRole("button", { name: "Sim, sair" });
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
});

test("entradas extremas em 390x844 mantêm zero overflow, inputs >= 16px e botões >= 44px", async ({ page }) => {
  account = null;
  const email = "harden-extremo@example.test";
  const longCategory = "SuperCategoriaDeTesteParaVerificarQuebraDeTextoSemEstourarLarguraNoCelular123456";
  expect(longCategory.length).toBe(80);
  const longDescription = "Compra extraordinária supermercado 🛒🎉💳 com descrição contínua SemEspacosParaForcarQuebraDeLinhaTotalmenteContida";
  profiles.set(
    email,
    new Map([
      ["ext-1", { id: "ext-1", description: longDescription, amount: 987654321, date: "2026-03-15", category: longCategory, paymentMethod: "credit" }],
    ]),
  );
  accountCategories.set(email, new Set([longCategory]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  async function assertLayoutAndTargets() {
    const metrics = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const smallButtons = [];
      for (const button of document.querySelectorAll("button")) {
        const rect = button.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.height < 43.5) {
          smallButtons.push({
            text: (button.getAttribute("aria-label") || button.textContent || "").trim(),
            height: rect.height,
          });
        }
      }
      const smallInputs = [];
      for (const field of document.querySelectorAll("input, select")) {
        const rect = field.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const style = getComputedStyle(field);
        if (style.opacity === "0") continue;
        const fontSize = parseFloat(style.fontSize);
        if (fontSize < 16) {
          smallInputs.push({ name: field.id || field.name || field.type, fontSize });
        }
      }
      return { overflow, smallButtons, smallInputs };
    });
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.smallButtons).toEqual([]);
    expect(metrics.smallInputs).toEqual([]);
    await expect(page.locator("[style]")).toHaveCount(0);
  }

  await expect(page.getByRole("heading", { name: longDescription })).toBeVisible();
  await assertLayoutAndTargets();

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar no histórico" })).toBeVisible();
  await assertLayoutAndTargets();

  await page.getByRole("button", { name: "Ajustes" }).click();
  await expect(page.getByLabel("Nova categoria")).toBeVisible();
  await assertLayoutAndTargets();

  await page.getByRole("button", { name: `Alterar ícone da categoria ${longCategory}` }).click();
  await assertLayoutAndTargets();
});

test("navegação em 3 abas, selo Online oculto, Offline visível e FAB circular 56px no mobile", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await synchronizedDiary(page);

  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav.getByRole("button", { name: "Início" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("button", { name: "Histórico" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Ajustes" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Análises" })).toHaveCount(0);

  await expect(page.locator(".shell-status")).toHaveCount(0);
  await expect(page.getByText("Online", { exact: true })).toHaveCount(0);

  const fab = nav.getByRole("button", { name: "Novo lançamento por voz" });
  const fabBox = await fab.boundingBox();
  expect(fabBox.width).toBeCloseTo(52, 0);
  expect(fabBox.height).toBeCloseTo(52, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  await page.goto(url + "/#analises");
  await expect(nav.getByRole("button", { name: "Início" })).toHaveAttribute("aria-current", "page");

  await context.setOffline(true);
  const offlineBadge = page.locator(".shell-status");
  await expect(offlineBadge).toBeVisible();
  await expect(offlineBadge).toHaveText("Offline");
  await context.setOffline(false);
  await expect(offlineBadge).toHaveCount(0);
});

test("extrato exibe subtotal diário, valores sem sinal negativo e expande ações por toque", async ({ page }) => {
  account = null;
  const email = "extrato-revolut@example.test";
  profiles.set(
    email,
    new Map([
      ["e1", { id: "e1", description: "Café da manhã", amount: 1850, date: "2026-03-15", category: "Café", paymentMethod: "pix" }],
      ["e2", { id: "e2", description: "Almoço executivo", amount: 4200, date: "2026-03-15", category: "Alimentação", paymentMethod: "debit" }],
      ["e3", { id: "e3", description: "Corrida de ontem", amount: 2790, date: "2026-03-14", category: "Transporte", paymentMethod: "credit" }],
    ]),
  );
  accountCategories.set(email, new Set(["Café", "Alimentação", "Transporte"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url + "/#historico");
  await login(page, email);

  const dayHeaders = page.locator(".expense-day-header");
  await expect(dayHeaders).toHaveCount(2);
  await expect(dayHeaders.nth(0)).toContainText("Hoje");
  await expect(dayHeaders.nth(0).locator(".expense-day-total")).toContainText("60,50");
  await expect(dayHeaders.nth(1)).toContainText("Ontem");
  await expect(dayHeaders.nth(1).locator(".expense-day-total")).toContainText("27,90");

  const amounts = await page.locator(".expense-amount").allTextContents();
  expect(amounts).toHaveLength(3);
  for (const amount of amounts) {
    expect(amount).not.toContain("-");
  }

  const toggle = page.getByRole("button", { name: "Almoço executivo" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Excluir" })).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Editar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Excluir" })).toBeVisible();

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Editar" })).toHaveCount(0);
});

test("Histórico filtra por múltiplos chips com Ver mais (+N), gaveta Filtros e Limpar filtros", async ({ page }) => {
  account = null;
  const email = "filtros-historico@example.test";
  profiles.set(
    email,
    new Map([
      ["f1", { id: "f1", description: "Mercado semana 1", amount: 18000, date: "2026-03-02", category: "Mercado", paymentMethod: "debit" }],
      ["f2", { id: "f2", description: "Mercado semana 2", amount: 22000, date: "2026-03-10", category: "Mercado", paymentMethod: "pix" }],
      ["f3", { id: "f3", description: "Uber centro", amount: 3500, date: "2026-03-05", category: "Transporte", paymentMethod: "credit" }],
      ["f4", { id: "f4", description: "Ônibus", amount: 600, date: "2026-03-12", category: "Transporte", paymentMethod: "cash" }],
      ["f5", { id: "f5", description: "Almoço", amount: 4500, date: "2026-03-08", category: "Alimentação", paymentMethod: "pix" }],
      [
        "f6",
        {
          id: "f6",
          description: "Fone Bluetooth",
          amount: 12000,
          date: "2026-03-14",
          category: "Tecnologia",
          paymentMethod: "credit",
          installmentGroup: "g-fone",
          installmentNumber: 1,
          installmentTotal: 3,
        },
      ],
      ["f7", { id: "f7", description: "Cinema", amount: 5000, date: "2026-03-15", category: "Lazer", paymentMethod: "credit" }],
    ]),
  );
  accountCategories.set(email, new Set(["Mercado", "Transporte", "Alimentação", "Tecnologia", "Lazer"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url + "/#historico");
  await login(page, email);

  const chipGroup = page.getByRole("group", { name: "Filtrar por categoria" });
  const allChip = chipGroup.getByRole("button", { name: "Todas" });
  await expect(allChip).toHaveAttribute("aria-pressed", "true");
  const moreChip = chipGroup.getByRole("button", { name: "Ver mais (+2)" });
  await expect(moreChip).toHaveAttribute("aria-expanded", "false");

  const drawerToggle = page.getByRole("button", { name: /^Filtros/ });
  await expect(drawerToggle).toHaveAttribute("aria-expanded", "false");
  await expect(drawerToggle.locator(".filter-badge")).toHaveCount(0);

  await chipGroup.getByRole("button", { name: "Mercado" }).click();
  await chipGroup.getByRole("button", { name: "Transporte" }).click();
  await expect(allChip).toHaveAttribute("aria-pressed", "false");
  await expect(drawerToggle.locator(".filter-badge")).toHaveCount(0);

  const chart = page.getByRole("region", { name: "Evolução no período" });
  await expect(chart.locator(".evolution-line")).toHaveCount(2);
  await expect(chart.locator(".evolution-legend")).toContainText("Mercado");
  await expect(chart.locator(".evolution-legend")).toContainText("Transporte");
  await expect(page.getByRole("heading", { name: "Cinema" })).toHaveCount(0);

  await moreChip.click();
  await expect(chipGroup.getByRole("button", { name: "Ver menos" })).toHaveAttribute("aria-expanded", "true");
  await expect(chipGroup.getByRole("button", { name: "Tecnologia" })).toBeVisible();
  await allChip.click();
  await expect(allChip).toHaveAttribute("aria-pressed", "true");

  await drawerToggle.click();
  await expect(drawerToggle).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("group", { name: "Forma de pagamento" }).getByRole("button", { name: "Crédito" }).click();
  await expect(drawerToggle.locator(".filter-badge")).toHaveText("1");
  await page.getByRole("group", { name: "Parcelamento" }).getByRole("button", { name: "Parcelado" }).click();
  await expect(drawerToggle.locator(".filter-badge")).toHaveText("2");
  await expect(page.getByRole("heading", { name: "Fone Bluetooth" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cinema" })).toHaveCount(0);

  await page.getByLabel("Valor mínimo (R$)").fill("500,00");
  await expect(drawerToggle.locator(".filter-badge")).toHaveText("3");
  await expect(page.getByText("Nenhum lançamento corresponde aos filtros aplicados.")).toBeVisible();

  await page.locator(".dashboard-empty").getByRole("button", { name: "Limpar filtros" }).click();
  await expect(drawerToggle.locator(".filter-badge")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Cinema" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("Ajustes exibe bloco recolhido Sobre o Ecoa com versão, autor e link externo seguro", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await synchronizedDiary(page);

  await page.getByRole("button", { name: "Ajustes" }).click();
  const about = page.locator("details.settings-about");
  await expect(about).toBeVisible();
  expect(await about.getAttribute("open")).toBeNull();

  await about.locator("summary").click();
  await expect(about).toHaveAttribute("open", "");
  await expect(about).toContainText("v0.1.0");
  await expect(about).toContainText("Eduardo Carvalho");
  const repoLink = about.getByRole("link", { name: "Código-fonte no GitHub" });
  await expect(repoLink).toHaveAttribute("href", "https://github.com/eduardo-fcarvalho/budgeting-with-ai");
  await expect(repoLink).toHaveAttribute("target", "_blank");
  await expect(repoLink).toHaveAttribute("rel", "noopener noreferrer");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("polish: theme-color acompanha claro/escuro e modo escuro mantém zero erros, zero overflow e foco visível em 390x844 e 1280x800", async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.emulateMedia({ colorScheme: "light" });
  account = null;
  const email = "polish-tema@example.test";
  profiles.set(
    email,
    new Map([
      ["p1", { id: "p1", description: "Almoço executivo", amount: 3850, date: "2026-03-15", category: "Alimentação", paymentMethod: "pix" }],
      ["p2", { id: "p2", description: "Corrida centro", amount: 2400, date: "2026-03-10", category: "Transporte", paymentMethod: "debit" }],
      ["p3", { id: "p3", description: "Cinema domingo", amount: 4500, date: "2026-03-05", category: "Lazer", paymentMethod: "credit" }],
    ]),
  );
  accountCategories.set(email, new Set(["Alimentação", "Transporte", "Lazer"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  const themeColor = () =>
    page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.getAttribute("content"));
  await expect.poll(themeColor).toBe("#f4f4f6");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  const manifest = await page.evaluate(async () => {
    const response = await fetch("/manifest.webmanifest");
    return response.json();
  });
  expect(manifest.background_color).toBe("#f4f4f6");
  expect(manifest.theme_color).toBe("#101218");

  await page.getByRole("button", { name: "Ajustes" }).click();
  const themeToggle = page.getByRole("button", { name: "Tema escuro" });
  await themeToggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(themeColor).toBe("#000000");

  await themeToggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect.poll(themeColor).toBe("#f4f4f6");

  await themeToggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect.poll(themeColor).toBe("#000000");

  async function assertPolishQuality() {
    const metrics = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const smallTexts = [];
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const hasDirectText = Array.from(el.childNodes).some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0,
        );
        if (!hasDirectText) continue;
        const fontSize = parseFloat(getComputedStyle(el).fontSize);
        if (fontSize < 11.9) {
          smallTexts.push({ tag: el.tagName, text: el.textContent.trim().slice(0, 30), fontSize });
        }
      }
      const smallControls = [];
      for (const el of document.querySelectorAll("button, summary, input, select")) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.height < 43.5) {
          smallControls.push({
            tag: el.tagName,
            text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30),
            height: rect.height,
          });
        }
      }
      const smallInputs = [];
      for (const el of document.querySelectorAll("input, select")) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const style = getComputedStyle(el);
        if (style.opacity === "0") continue;
        const fontSize = parseFloat(style.fontSize);
        if (fontSize < 16) {
          smallInputs.push({ tag: el.tagName, name: el.id || el.name || el.type, fontSize });
        }
      }
      return { overflow, smallTexts, smallControls, smallInputs };
    });
    expect(metrics.overflow).toBeLessThanOrEqual(0);
    expect(metrics.smallTexts).toEqual([]);
    expect(metrics.smallControls).toEqual([]);
    expect(metrics.smallInputs).toEqual([]);
    await expect(page.locator("[style]")).toHaveCount(0);
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(viewport);

    await page.getByRole("button", { name: "Início" }).click();
    await expect(page.getByRole("heading", { name: "Por categoria" })).toBeVisible();
    await assertPolishQuality();

    await page.getByRole("button", { name: "Histórico", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Evolução no período" })).toBeVisible();
    const drawerToggle = page.getByRole("button", { name: /^Filtros/ });
    if ((await drawerToggle.getAttribute("aria-expanded")) === "false") {
      await drawerToggle.click();
    }
    await assertPolishQuality();

    await page.getByRole("button", { name: "Ajustes" }).click();
    await expect(page.getByRole("heading", { name: "Categorias pessoais" })).toBeVisible();
    const about = page.locator("details.settings-about");
    if ((await about.getAttribute("open")) === null) {
      await about.locator("summary").click();
    }
    await assertPolishQuality();
  }

  // Verify keyboard :focus-visible rings on summary, SVG bar/point g[role="button"], and expense row
  const aboutSummary = page.locator("details.settings-about summary");
  await aboutSummary.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const summaryFocus = await aboutSummary.evaluate((el) => ({
    matches: el.matches(":focus-visible"),
    outlineWidth: getComputedStyle(el).outlineWidth,
    outlineStyle: getComputedStyle(el).outlineStyle,
  }));
  expect(summaryFocus).toEqual({ matches: true, outlineWidth: "3px", outlineStyle: "solid" });

  await page.getByRole("button", { name: "Início" }).click();
  await page.getByRole("button", { name: "Alternar para gráfico de barras" }).click();
  const firstBar = page.locator(".bar-column").first();
  await firstBar.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const barFocus = await firstBar.evaluate((el) => ({
    matches: el.matches(":focus-visible"),
    outlineWidth: getComputedStyle(el).outlineWidth,
    outlineStyle: getComputedStyle(el).outlineStyle,
  }));
  expect(barFocus).toEqual({ matches: true, outlineWidth: "3px", outlineStyle: "solid" });

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const firstPoint = page.locator(".evolution-point").first();
  await firstPoint.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const pointFocus = await firstPoint.evaluate((el) => ({
    matches: el.matches(":focus-visible"),
    outlineWidth: getComputedStyle(el).outlineWidth,
    outlineStyle: getComputedStyle(el).outlineStyle,
  }));
  expect(pointFocus).toEqual({ matches: true, outlineWidth: "3px", outlineStyle: "solid" });

  const firstToggle = page.locator(".expense-toggle").first();
  await firstToggle.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const rowFocus = await page.locator(".expense-row").first().evaluate((el) => ({
    outlineWidth: getComputedStyle(el).outlineWidth,
    outlineStyle: getComputedStyle(el).outlineStyle,
  }));
  expect(rowFocus).toEqual({ outlineWidth: "3px", outlineStyle: "solid" });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("tocar em .voice-orb dentro de Gravar gasto inicia gravação e anima .voice-pulse", async ({ page, context }) => {
  account = null;
  const email = "voice-orb-trigger@example.test";
  accountCategories.set(email, new Set(["Alimentação"]));
  await context.grantPermissions(["microphone"], { origin: url });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  const voiceDialog = page.getByRole("dialog", { name: "Registro por voz" });
  const trigger = voiceDialog.getByRole("button", { name: "Gravar lançamento", exact: true });
  await expect(trigger).toHaveCount(1);
  const orb = trigger.locator(".voice-orb");
  await expect(orb).toBeVisible();
  await orb.click();

  const recorder = voiceDialog.locator(".voice-recorder");
  await expect(recorder).toHaveAttribute("data-state", "recording");
  await expect(voiceDialog.getByRole("button", { name: "Parar e interpretar" })).toBeVisible();
  const pulseAnimation = await recorder.locator(".voice-pulse span").first().evaluate(
    (element) => getComputedStyle(element).animationName,
  );
  expect(pulseAnimation).toBe("voice-processing");
  await voiceDialog.getByRole("button", { name: "Cancelar gravação" }).click();
  await expect(recorder).toHaveAttribute("data-state", "idle");
});

test("criação inline de categoria com 0 categorias preserva rascunho de voz e confirma gasto sem sair do modal", async ({ page, context }) => {
  account = null;
  const email = "inline-categoria-rascunho@example.test";
  await context.grantPermissions(["microphone"], { origin: url });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.route(url + "/api/drafts", (route) =>
    route.fulfill({
      json: {
        description: "Padaria da esquina",
        amount: 2450,
        date: "2026-03-15",
        category: null,
        paymentMethod: "pix",
      },
    }),
  );
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("button", { name: "Gravar lançamento" }).click();
  const stop = page.getByRole("button", { name: "Parar e interpretar" });
  await expect(stop).toBeEnabled();
  await page.waitForTimeout(450);
  await stop.click();

  const review = page.getByRole("dialog", { name: "Revisar rascunho" });
  await expect(review.getByLabel("Descrição")).toHaveValue("Padaria da esquina");
  await expect(review.getByLabel("Valor (R$)", { exact: true })).toHaveValue("24,50");
  await expect(review.getByRole("button", { name: "Gerenciar categorias" })).toBeVisible();

  await review.getByRole("button", { name: "Criar categoria" }).click();
  await expect(review.getByRole("alert")).toHaveText("Informe o nome da categoria pessoal.");

  await review.getByLabel("Nova categoria pessoal").fill("Padaria");
  await review.getByRole("button", { name: "Criar categoria" }).click();

  await expect(review.getByLabel("Categoria", { exact: true })).toHaveValue("Padaria");
  await expect(review.getByLabel("Descrição")).toHaveValue("Padaria da esquina");
  await expect(review.getByLabel("Valor (R$)", { exact: true })).toHaveValue("24,50");
  await review.getByRole("button", { name: "Confirmar gasto" }).click();

  await expect(review).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Padaria da esquina" })).toBeVisible();
});

test("exclusão de categoria em Ajustes exige confirmação em 2 passos e exibe erro 409 inline na linha", async ({ page }) => {
  account = null;
  const email = "confirmacao-categoria@example.test";
  profiles.set(
    email,
    new Map([
      ["c1", { id: "c1", date: "2026-03-15", description: "Passagem", amount: 500, category: "Transporte", paymentMethod: "pix" }],
    ]),
  );
  accountCategories.set(email, new Set(["Transporte", "Lazer"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url + "/#ajustes");
  await login(page, email);

  const section = page.getByRole("region", { name: "Categorias pessoais" });
  const lazerItem = section.locator("li.category-item", { hasText: "Lazer" });
  const deleteLazer = lazerItem.getByRole("button", { name: "Excluir categoria Lazer" });
  await deleteLazer.click();
  await expect(lazerItem.getByText('Excluir "Lazer"?')).toBeVisible();
  const cancelBtn = lazerItem.getByRole("button", { name: "Cancelar" });
  await expect(cancelBtn).toBeFocused();
  await cancelBtn.click();
  await expect(lazerItem.getByText('Excluir "Lazer"?')).toHaveCount(0);
  await expect(deleteLazer).toBeFocused();
  await expect(lazerItem).toBeVisible();

  await deleteLazer.click();
  await lazerItem.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(section.locator("li.category-item", { hasText: "Lazer" })).toHaveCount(0);

  const transporteItem = section.locator("li.category-item", { hasText: "Transporte" });
  await transporteItem.getByRole("button", { name: "Excluir categoria Transporte" }).click();
  await transporteItem.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(transporteItem.getByRole("alert")).toHaveText(
    "Não é possível excluir uma categoria pessoal que possui gastos.",
  );
});

test("busca no Histórico sincroniza com EvolutionChart, Limpar filtros limpa a busca e min > max exibe alerta inline", async ({ page }) => {
  account = null;
  const email = "busca-grafico-faixa@example.test";
  profiles.set(
    email,
    new Map([
      ["s1", { id: "s1", description: "Café especial", amount: 1800, date: "2026-03-03", category: "Café", paymentMethod: "pix" }],
      ["s2", { id: "s2", description: "Passagem de ônibus", amount: 600, date: "2026-03-10", category: "Transporte", paymentMethod: "cash" }],
      ["s3", { id: "s3", description: "Jantar", amount: 9500, date: "2026-03-15", category: "Alimentação", paymentMethod: "credit" }],
    ]),
  );
  accountCategories.set(email, new Set(["Café", "Transporte", "Alimentação"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url + "/#historico");
  await login(page, email);

  const chart = page.getByRole("region", { name: "Evolução no período" });
  await expect(chart.locator(".evolution-point")).toHaveCount(3);

  const search = page.getByRole("searchbox", { name: "Buscar no histórico" });
  await search.fill("onibus");
  await expect(page.getByRole("heading", { name: "Passagem de ônibus" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Jantar" })).toHaveCount(0);
  await expect(chart.locator(".evolution-point")).toHaveCount(1);

  await page.locator(".history-filters-panel").getByRole("button", { name: "Limpar filtros" }).click();
  await expect(search).toHaveValue("");
  await expect(chart.locator(".evolution-point")).toHaveCount(3);
  await expect(page.getByRole("heading", { name: "Jantar" })).toBeVisible();

  await page.getByRole("button", { name: /^Filtros/ }).click();
  const minInput = page.getByLabel("Valor mínimo (R$)");
  const maxInput = page.getByLabel("Valor máximo (R$)");
  await minInput.fill("abc");
  await expect(minInput).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".history-filters-panel").getByRole("alert")).toHaveText(
    "Informe um valor válido em reais.",
  );

  await minInput.fill("100,00");
  await maxInput.fill("20,00");
  await expect(minInput).toHaveAttribute("aria-invalid", "true");
  await expect(maxInput).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(".history-filters-panel").getByRole("alert")).toHaveText(
    "O valor mínimo não pode ser maior que o máximo.",
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("EvolutionChart usa roving tabindex com 1 parada de Tab e navegação por setas", async ({ page }) => {
  account = null;
  const email = "roving-evolution@example.test";
  profiles.set(
    email,
    new Map([
      ["e1", { id: "e1", description: "Padaria", amount: 1500, date: "2026-03-02", category: "Café", paymentMethod: "pix" }],
      ["e2", { id: "e2", description: "Mercado", amount: 8500, date: "2026-03-08", category: "Mercado", paymentMethod: "debit" }],
      ["e3", { id: "e3", description: "Jantar", amount: 12000, date: "2026-03-14", category: "Alimentação", paymentMethod: "credit" }],
    ]),
  );
  accountCategories.set(email, new Set(["Café", "Mercado", "Alimentação"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url + "/#historico");
  await login(page, email);

  const chart = page.getByRole("region", { name: "Evolução no período" });
  const points = chart.locator(".evolution-point");
  await expect(points).toHaveCount(3);
  await expect(chart.locator('.evolution-point[tabindex="0"]')).toHaveCount(1);
  await expect(chart.locator('.evolution-point[tabindex="-1"]')).toHaveCount(2);

  const activePoint = chart.locator('.evolution-point[tabindex="0"]');
  await activePoint.focus();
  await expect(chart.locator(".evolution-readout")).toContainText("14/03");

  await page.keyboard.press("ArrowLeft");
  await expect(points.nth(1)).toBeFocused();
  await expect(points.nth(1)).toHaveAttribute("tabindex", "0");
  await expect(chart.locator(".evolution-readout")).toContainText("08/03");

  await page.keyboard.press("ArrowLeft");
  await expect(points.nth(0)).toBeFocused();
  await expect(chart.locator(".evolution-readout")).toContainText("02/03");

  await page.keyboard.press("ArrowRight");
  await expect(points.nth(1)).toBeFocused();
  await expect(chart.locator(".evolution-readout")).toContainText("08/03");

  await page.keyboard.press("End");
  await expect(points.nth(2)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(points.nth(0)).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(chart.locator(".evolution-point:focus")).toHaveCount(0);
});

test("higiene WAI-ARIA em Início, Histórico, Editor e Ajustes (sem aria-controls órfão, aria-invalid em group ou aria-label em span)", async ({ page }) => {
  account = null;
  const email = "aria-hygiene@example.test";
  profiles.set(
    email,
    new Map([
      ["a1", { id: "a1", description: "Notebook", amount: 50000, date: "2026-03-01", category: "Tecnologia", paymentMethod: "credit", installmentNumber: 1, installmentTotal: 3, installmentGroup: "grp-1" }],
      ["a2", { id: "a2", description: "Almoço", amount: 4000, date: "2026-03-02", category: "Alimentação", paymentMethod: "pix" }],
      ["a3", { id: "a3", description: "Ônibus", amount: 600, date: "2026-03-03", category: "Transporte", paymentMethod: "cash" }],
      ["a4", { id: "a4", description: "Livro", amount: 5000, date: "2026-03-04", category: "Educação", paymentMethod: "debit" }],
      ["a5", { id: "a5", description: "Cinema", amount: 3500, date: "2026-03-05", category: "Lazer", paymentMethod: "pix" }],
      ["a6", { id: "a6", description: "Farmácia", amount: 2500, date: "2026-03-06", category: "Saúde", paymentMethod: "debit" }],
      ["a7", { id: "a7", description: "Ração", amount: 8000, date: "2026-03-07", category: "Pets", paymentMethod: "pix" }],
    ]),
  );
  accountCategories.set(email, new Set(["Tecnologia", "Alimentação", "Transporte", "Educação", "Lazer", "Saúde", "Pets"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  const checkAriaHygiene = async () => {
    return page.evaluate(() => {
      const orphanControls = Array.from(document.querySelectorAll("[aria-controls]"))
        .filter((el) => !document.getElementById(el.getAttribute("aria-controls")))
        .map((el) => el.getAttribute("aria-controls"));
      const invalidGroups = document.querySelectorAll('[role="group"][aria-invalid]').length;
      const labelledSpans = Array.from(document.querySelectorAll("span[aria-label]:not([role])")).length;
      return { orphanControls, invalidGroups, labelledSpans };
    });
  };

  expect(await checkAriaHygiene()).toEqual({ orphanControls: [], invalidGroups: 0, labelledSpans: 0 });

  await page.getByRole("button", { name: "Alternar para gráfico de barras" }).click();
  const outrasBar = page.locator(".bar-column", { hasText: "Outras" });
  await expect(outrasBar).toHaveAttribute("aria-expanded", "false");
  await expect(outrasBar).not.toHaveAttribute("aria-pressed");
  expect(await checkAriaHygiene()).toEqual({ orphanControls: [], invalidGroups: 0, labelledSpans: 0 });

  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  expect(await checkAriaHygiene()).toEqual({ orphanControls: [], invalidGroups: 0, labelledSpans: 0 });
  await page.getByRole("button", { name: /^Filtros/ }).click();
  await page.locator("#history-advanced-filters").getByRole("button", { name: "Pix" }).click();
  expect(await checkAriaHygiene()).toEqual({ orphanControls: [], invalidGroups: 0, labelledSpans: 0 });

  await page.getByRole("button", { name: "Ajustes" }).click();
  expect(await checkAriaHygiene()).toEqual({ orphanControls: [], invalidGroups: 0, labelledSpans: 0 });

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Preencher manualmente" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar gasto" }).click();
  expect(await checkAriaHygiene()).toEqual({ orphanControls: [], invalidGroups: 0, labelledSpans: 0 });
});

test("ExpenseEditor limita chips rápidos a 4 com CategoryIcon e oferece presets 2x/3x/6x/12x", async ({ page }) => {
  account = null;
  const email = "editor-lote2@example.test";
  profiles.set(email, new Map());
  accountCategories.set(
    email,
    new Set(["Alimentação", "Casa", "Educação", "Lazer", "Saúde", "Transporte"]),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  await page.getByRole("button", { name: "Novo lançamento por voz" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Preencher manualmente" }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });

  const quickChips = editor.locator(".editor-categories button");
  await expect(quickChips).toHaveCount(4);
  await expect(editor.locator(".editor-categories button svg[data-icon]")).toHaveCount(4);
  await expect(editor.locator(".editor-categories .category-dot")).toHaveCount(0);

  await editor.getByLabel("Categoria", { exact: true }).selectOption("Transporte");
  await expect(quickChips).toHaveCount(4);
  await expect(quickChips.first()).toContainText("Transporte");
  await expect(quickChips.first()).toHaveAttribute("aria-pressed", "true");

  await editor.getByRole("button", { name: "Crédito" }).click();
  const presets = editor.getByRole("group", { name: "Parcelas rápidas" });
  await expect(presets.getByRole("button")).toHaveCount(4);
  await presets.getByRole("button", { name: "6x" }).click();
  await expect(editor.getByLabel("Parcelas", { exact: true })).toHaveValue("6");
  await expect(presets.getByRole("button", { name: "6x" })).toHaveAttribute("aria-pressed", "true");
  await presets.getByRole("button", { name: "12x" }).click();
  await expect(editor.getByLabel("Parcelas", { exact: true })).toHaveValue("12");
  await expect(presets.getByRole("button", { name: "12x" })).toHaveAttribute("aria-pressed", "true");
});

test("CategorySettings agrupa picker de ícones e fecha com Escape ou Fechar restaurando foco", async ({ page }) => {
  account = null;
  const email = "picker-lote2@example.test";
  profiles.set(email, new Map());
  accountCategories.set(email, new Set(["Alimentação", "Casa"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url + "/#ajustes");
  await login(page, email);

  const trigger = page.getByRole("button", { name: "Alterar ícone da categoria Alimentação" });
  await trigger.click();
  const picker = page.getByRole("group", { name: "Escolher ícone para Alimentação" });
  await expect(picker).toBeVisible();
  await expect(picker.locator(".category-icon-group")).toHaveCount(5);
  await expect(picker.locator(".category-icon-picker-current")).toContainText("Ícone:");

  await picker.getByRole("button", { name: "Café e padaria" }).focus();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "Fechar" }).click();
  await expect(picker).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("Login com erro usa role=alert, Gastos recentes mostra corte e Ajustes oferece Seguir sistema", async ({ page }) => {
  account = null;
  const email = "lote2-ux@example.test";
  profiles.set(
    email,
    new Map([
      ["r1", { id: "r1", description: "Item 1", amount: 1000, date: "2026-03-15", category: "Casa", paymentMethod: "pix" }],
      ["r2", { id: "r2", description: "Item 2", amount: 2000, date: "2026-03-14", category: "Casa", paymentMethod: "pix" }],
      ["r3", { id: "r3", description: "Item 3", amount: 3000, date: "2026-03-13", category: "Casa", paymentMethod: "pix" }],
      ["r4", { id: "r4", description: "Item 4", amount: 4000, date: "2026-03-12", category: "Casa", paymentMethod: "pix" }],
      ["r5", { id: "r5", description: "Item 5", amount: 5000, date: "2026-03-11", category: "Casa", paymentMethod: "pix" }],
    ]),
  );
  accountCategories.set(email, new Set(["Casa"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);

  await page.route(url + "/api/login", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({}) }),
  );
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("errada");
  await page.getByRole("button", { name: "Entrar no Ecoa" }).click();
  await expect(page.locator(".auth-error[role='alert']")).toBeVisible();
  await page.unroute(url + "/api/login");

  await login(page, email);
  await expect(page.getByText("Mostrando 4 de 5 lançamentos")).toBeVisible();
  await expect(page.locator(".expense-row .expense-chevron")).toHaveCount(4);

  await page.getByRole("button", { name: "Ajustes" }).click();
  await expect(page.getByRole("button", { name: "Seguir sistema" })).toHaveCount(0);
  await page.getByRole("button", { name: "Tema escuro" }).click();
  const followSystem = page.getByRole("button", { name: "Seguir sistema" });
  await expect(followSystem).toBeVisible();
  await followSystem.click();
  await expect(followSystem).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("budgeting-theme"))).toBeNull();
});

test("entradas, saldo, atalho manual, rascunho de voz, gráficos e evidências visuais", async ({ page, context }) => {
  account = null;
  voiceEnabled = true;
  const email = "entradas-saldo@example.test";
  profiles.set(
    email,
    new Map([
      ["s1", { id: "s1", description: "Salário", amount: 500000, date: "2026-03-05", category: "Renda", kind: "income", paymentMethod: null }],
      ["s2", { id: "s2", description: "Freelance", amount: 120000, date: "2026-03-12", category: "Renda", kind: "income", paymentMethod: "pix" }],
      ["g1", { id: "g1", description: "Aluguel", amount: 220000, date: "2026-03-05", category: "Casa", paymentMethod: "pix" }],
      ["g2", { id: "g2", description: "Mercado", amount: 65000, date: "2026-03-10", category: "Mercado", kind: "expense", paymentMethod: "debit" }],
      ["g3", { id: "g3", description: "Almoço", amount: 8500, date: "2026-03-15", category: "Alimentação", kind: "expense", paymentMethod: "pix" }],
      ["s3", { id: "s3", description: "Reembolso", amount: 4000, date: "2026-03-15", category: "Renda", kind: "income", paymentMethod: "pix" }],
    ]),
  );
  accountCategories.set(email, new Set(["Renda", "Casa", "Mercado", "Alimentação"]));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  // Hero: saldo positivo (6240 - 2935 = +3305)
  const heroTitle = page.locator(".summary h2");
  await expect(heroTitle).toHaveText("Saldo do mês");
  const heroBalance = page.locator(".summary > strong");
  await expect(heroBalance).toHaveAttribute("data-balance", "positive");
  await expect(heroBalance).toContainText("3.305,00");
  await expect(page.locator('.summary-flow-item[data-kind="income"]')).toContainText("6.240,00");
  await expect(page.locator('.summary-flow-item[data-kind="expense"]')).toContainText("2.935,00");

  // Zero inline styles (CSP) e barra inferior 390px sem overflow + alvos >= 44px
  expect(await page.locator("[style]").count()).toBe(0);
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const manualBtn = nav.getByRole("button", { name: "Novo lançamento manual" });
  const voiceBtn = nav.getByRole("button", { name: "Novo lançamento por voz" });
  const manualBox = await manualBtn.boundingBox();
  const voiceBox = await voiceBtn.boundingBox();
  expect(manualBox.width).toBeCloseTo(48, 0);
  expect(manualBox.height).toBeCloseTo(48, 0);
  expect(voiceBox.width).toBeCloseTo(52, 0);
  expect(voiceBox.height).toBeCloseTo(52, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  for (const el of await nav.locator("button:visible").all()) {
    const box = await el.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  // Screenshot 1: Início claro (habilitado via SAVE_SCREENSHOTS=<dir>)
  const shotDir = process.env.SAVE_SCREENSHOTS;
  if (shotDir) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shotDir, "inicio-saldo-claro.png"), fullPage: false, animations: "disabled" });
  }

  // Checar 360px também sem overflow
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.setViewportSize({ width: 390, height: 844 });

  // Checar tema escuro + Screenshot 2: Início escuro
  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Tema escuro" }).click();
  await page.getByRole("button", { name: "Início" }).click();
  await expect(heroBalance).toBeVisible();
  if (shotDir) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shotDir, "inicio-saldo-escuro.png"), fullPage: false, animations: "disabled" });
  }

  // Voltar ao claro para demais screenshots
  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Tema escuro" }).click();
  await page.getByRole("button", { name: "Início" }).click();

  // Desktop (>= 1024px): Novo por voz + Novo manual
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(nav.locator(".shell-new.shell-new-desktop")).toHaveText("Novo por voz");
  await expect(nav.locator(".shell-new-manual.shell-new-desktop")).toHaveText("Novo manual");
  await expect(nav.locator(".shell-new.shell-new-desktop")).toBeVisible();
  await expect(nav.locator(".shell-new-manual.shell-new-desktop")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });

  // Breakdown alternador Gastos / Entradas
  const breakdown = page.locator(".breakdown");
  const kindToggle = breakdown.getByRole("group", { name: "Tipo no gráfico por categoria" });
  await kindToggle.getByRole("button", { name: "Entradas" }).click();
  await expect(breakdown.locator(".legend-category", { hasText: "Renda" })).toBeVisible();
  await expect(breakdown.locator(".legend-category", { hasText: "Casa" })).toHaveCount(0);

  // Botão manual abre direto o editor manual (sem passar por voz)
  await manualBtn.click();
  const manualEditor = page.getByRole("dialog", { name: "Novo gasto" });
  await expect(manualEditor).toBeVisible();
  await expect(manualEditor.getByRole("button", { name: "Gravar lançamento" })).toHaveCount(0);

  // Alternar para Entrada: sem forma de pagamento obrigatória, sem campo de parcelas
  await manualEditor.getByRole("group", { name: "Tipo de lançamento" }).getByRole("button", { name: "Entrada" }).click();
  const incomeEditor = page.getByRole("dialog", { name: "Nova entrada" });
  await expect(incomeEditor.getByText("Forma de recebimento (opcional)")).toBeVisible();
  await expect(incomeEditor.getByLabel("Parcelas")).toHaveCount(0);
  await incomeEditor.getByLabel("Valor (R$)", { exact: true }).fill("350,00");
  await incomeEditor.getByLabel("Descrição").fill("Dividendos mensais");
  await incomeEditor.getByLabel("Categoria", { exact: true }).selectOption("Renda");
  // Screenshot 3: Editor em modo Entrada
  if (shotDir) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shotDir, "editor-entrada.png"), fullPage: false, animations: "disabled" });
  }
  const styledInEditor = await page.locator("[style]").evaluateAll((els) =>
    els
      .filter((el) => (el.getAttribute("style") ?? "").trim().length > 0)
      .map((el) => `${el.tagName}.${el.className}:${el.getAttribute("style")}`),
  );
  expect(styledInEditor.filter((entry) => !entry.startsWith("DIALOG.expense-editor:"))).toEqual([]);
  await incomeEditor.getByRole("button", { name: "Confirmar entrada" }).click();
  await expect(incomeEditor).toHaveCount(0);
  await expect(page.getByText("Entrada confirmada.")).toBeVisible();

  // Botão voz abre direto gravação e rascunho income pré-seleciona Entrada sem exigir pagamento
  await spyMicrophone(page, context);
  await page.route(url + "/api/drafts", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        kind: "income",
        description: "Bônus projeto",
        amount: 20000,
        date: "2026-03-15",
        category: "Renda",
        paymentMethod: null,
        installments: 3,
      }),
    }),
  );
  await voiceBtn.click();
  const voiceDialog = page.getByRole("dialog", { name: "Registro por voz" });
  await expect(voiceDialog).toBeVisible();
  await voiceDialog.getByRole("button", { name: "Gravar lançamento" }).click();
  await expect(voiceDialog.getByRole("button", { name: "Parar e interpretar" })).toBeVisible();
  await voiceDialog.getByRole("button", { name: "Parar e interpretar" }).click();
  const reviewDialog = page.getByRole("dialog", { name: "Revisar rascunho" });
  await expect(reviewDialog.getByRole("group", { name: "Tipo de lançamento" }).getByRole("button", { name: "Entrada" })).toHaveAttribute("aria-pressed", "true");
  await expect(reviewDialog.getByLabel("Parcelas")).toHaveCount(0);
  await reviewDialog.getByRole("button", { name: "Confirmar entrada" }).click();
  await expect(reviewDialog).toHaveCount(0);
  await page.unroute(url + "/api/drafts");

  // Histórico: filtro Todos / Gastos / Entradas + Evolução com 2 linhas (Gastos contínuo, Entradas tracejado)
  await page.getByRole("button", { name: "Histórico", exact: true }).click();
  const historyKind = page.getByRole("group", { name: "Tipo de lançamento" });
  await expect(historyKind.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".evolution-line")).toHaveCount(2);
  await expect(page.locator(".evolution-legend")).toBeVisible();
  await expect(page.locator('.evolution-series[data-tone="0"] .evolution-line')).toHaveAttribute("stroke-dasharray", "6 4");
  expect(await page.locator("[style]").count()).toBe(0);

  // Screenshot 4: Histórico com filtro Todos/Gastos/Entradas e 2 linhas na Evolução
  if (shotDir) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(shotDir, "historico-filtro-evolucao.png"), fullPage: true, animations: "disabled" });
    await page.evaluate(() => window.scrollTo(0, 0));
  }

  // Renomeação do filtro avançado Tipo -> Parcelamento
  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await expect(page.getByRole("group", { name: "Parcelamento" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Tipo de gasto" })).toHaveCount(0);

  // Filtrar Entradas no Histórico e excluir entrada com texto diferenciado
  await historyKind.getByRole("button", { name: "Entradas" }).click();
  await expect(page.locator(".evolution-line")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Aluguel" })).toHaveCount(0);
  const bonusRow = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Bônus projeto" }) });
  await expect(bonusRow).toContainText("Entrada");
  await expect(bonusRow).toContainText("+");
  await bonusRow.getByRole("button", { name: "Bônus projeto" }).click();
  await bonusRow.getByRole("button", { name: "Editar" }).click();
  const editIncome = page.getByRole("dialog", { name: "Editar entrada" });
  await editIncome.getByRole("button", { name: "Pix" }).click();
  await editIncome.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(bonusRow).toContainText("Pix");
  await bonusRow.getByRole("button", { name: "Excluir" }).click();
  await expect(bonusRow.getByText("Excluir esta entrada?")).toBeVisible();
  await bonusRow.getByRole("button", { name: "Sim, excluir" }).click();
  await expect(page.getByText("Entrada excluída.")).toBeVisible();

  // Verificar saldo zero e negativo no Hero
  await page.getByRole("button", { name: "Início" }).click();
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(heroBalance).toHaveAttribute("data-balance", "neutral");
  await expect(heroBalance).toContainText("0,00");

  // Adicionar gasto maior que entradas para testar saldo negativo
  await page.getByRole("button", { name: "Próximo mês" }).click();
  await manualBtn.click();
  const negEditor = page.getByRole("dialog", { name: "Novo gasto" });
  await negEditor.getByLabel("Valor (R$)", { exact: true }).fill("10.000,00");
  await negEditor.getByLabel("Descrição").fill("Viagem cara");
  await negEditor.getByRole("button", { name: "Pix" }).click();
  await negEditor.getByLabel("Categoria", { exact: true }).selectOption("Casa");
  await negEditor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(heroBalance).toHaveAttribute("data-balance", "negative");
  await expect(heroBalance).toContainText("-");
});

test("voz desativada exibe apenas 1 botão manual circular de 56px no mobile", async ({ page }) => {
  account = null;
  voiceEnabled = false;
  const email = "solo-manual@example.test";
  accountCategories.set(email, new Set(["Casa"]));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await login(page, email);

  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  const soloBtn = nav.getByRole("button", { name: "Novo lançamento", exact: true });
  await expect(soloBtn).toBeVisible();
  await expect(nav.getByRole("button", { name: "Novo lançamento por voz" })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "Novo lançamento manual" })).toHaveCount(0);
  const box = await soloBtn.boundingBox();
  expect(box.width).toBeCloseTo(56, 0);
  expect(box.height).toBeCloseTo(56, 0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
