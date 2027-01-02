import { test, expect } from "@playwright/test";

const url = process.env.BUDGETING_IMAGE_URL;
const loginPassword = "somente-teste-123";
test.skip(!url, "Requer a URL da imagem do piloto com o banco de teste.");

async function login(page, account) {
  // Playwright inclui o argumento de fill nos logs quando a ação falha.
  await page.getByLabel("E-mail").evaluate((field, value) => { field.value = value; }, `${account}@example.test`);
  await page.getByLabel("Senha").evaluate((field, value) => { field.value = value; }, loginPassword);
  await page.getByRole("button", { name: "Entrar no Ecoa" }).click();
}

async function createCategory(page, category) {
  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByLabel("Nova categoria").fill(category);
  await page.getByRole("button", { name: "Adicionar categoria" }).click();
  await expect(page.getByRole("button", { name: `Excluir categoria ${category}` })).toBeVisible();
}

async function confirmExpense(page, description, category) {
  await page.getByRole("button", { name: "Novo lançamento", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Novo gasto" });
  await expect(editor.getByLabel("Valor (R$)", { exact: true })).toBeFocused();
  await editor.getByLabel("Valor (R$)", { exact: true }).fill("23,45");
  await editor.getByLabel("Descrição").fill(description);
  await editor.getByRole("button", { name: "Pix" }).click();
  await editor.getByLabel("Categoria", { exact: true }).selectOption(category);
  await editor.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByRole("heading", { name: description })).toBeVisible();
}

test("imagem do piloto persiste gastos e separa as contas no mesmo navegador", async ({ page, context }) => {
  const cspViolations = [];
  await page.exposeFunction("reportCspViolation", (violation) => {
    cspViolations.push(violation);
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      window.reportCspViolation(`${event.violatedDirective}:${event.blockedURI}`);
    });
  });
  await page.clock.setFixedTime(new Date(2026, 2, 15, 12));
  await page.goto(url);
  await expect(page.locator(".brand").getByText("Ecoa", { exact: true })).toBeVisible();
  await login(page, "a");
  const description = "Passagem fictícia da primeira conta";
  const category = "Transporte de teste";
  await createCategory(page, category);
  await page.getByRole("button", { name: "Início" }).click();
  await confirmExpense(page, description, category);

  await page.reload();
  const saved = page.getByRole("heading", { name: description });
  const row = page.getByRole("listitem").filter({ has: saved });
  await expect(row).toContainText(category);
  await expect(row).toContainText("23,45");
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(saved).toBeVisible();
  await expect(page.getByRole("button", { name: "Novo lançamento manual" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Novo lançamento por voz" })).toBeDisabled();
  await page.getByRole("button", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Sair", exact: true }).click();
  await page.getByRole("button", { name: "Sim, sair" }).click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();

  const logout = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/logout" && response.request().method() === "POST"
  );
  await context.setOffline(false);
  expect((await logout).status()).toBe(204);
  await page.goto(url);
  await login(page, "b");
  await expect(page.getByText("Nenhum lançamento em", { exact: false })).toBeVisible();
  await expect(saved).toHaveCount(0);
  await createCategory(page, "Leitura de teste");
  await page.getByRole("button", { name: "Início" }).click();
  await confirmExpense(page, "Livro fictício da segunda conta", "Leitura de teste");
  expect(cspViolations).toEqual([]);
});
