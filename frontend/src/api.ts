export class HttpError extends Error {
  status: number;
  readonly code: string | null;
  readonly authRateLimited: boolean;
  constructor(status: number, code: string | null) {
    const authRateLimited = status === 429 && code === "auth-rate-limited";
    const descriptions: Record<number, string> = {
      400: "Confira os campos e tente novamente.",
      401: "Entre novamente para continuar.",
      403: "Sua sessão mudou. Atualize a página.",
      409: "Os dados mudaram. Atualize o histórico.",
      413: "A gravação é muito longa.",
      422: "O áudio precisa de revisão. Digite ou grave novamente.",
      429: "O limite de voz foi atingido. Você pode digitar o gasto.",
      503: "Serviço temporariamente indisponível. Você pode digitar o gasto.",
    };
    const codeMessages: Record<string, string> = {
      "category-already-exists": "Essa categoria pessoal já existe.",
      "category-in-use": "Não é possível excluir uma categoria pessoal que possui gastos.",
      "category-not-found": "Selecione uma categoria pessoal cadastrada.",
      "invalid-category-icon": "Selecione um ícone válido para a categoria.",
      "invite-invalid": "Este link de convite é inválido, expirou ou já foi usado.",
      "email-already-exists": "Já existe uma conta cadastrada com este e-mail.",
      "invalid-email": "Informe um e-mail válido.",
      "invalid-password": "Use uma senha com pelo menos 12 caracteres.",
      "installments-require-credit": "O parcelamento está disponível apenas para pagamentos no crédito.",
      "expense-already-installment": "Este gasto já faz parte de um parcelamento.",
      "payment-method-required": "Selecione a forma de pagamento para este gasto.",
      "income-cannot-be-installment": "Entradas não podem ser parceladas.",
    };
    super(authRateLimited
      ? "Muitas solicitações. Aguarde e tente novamente."
      : (code && codeMessages[code]) || descriptions[status] || "Falha no servidor. Tente novamente.");
    this.status = status;
    this.code = code;
    this.authRateLimited = authRateLimited;
  }
}
export type Session = { user: string | null; csrf: string; voice: boolean };
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch("/api/" + path, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    signal:
      init.signal || AbortSignal.timeout(path === "drafts" ? 75000 : 20000),
  });
  if (!response.ok)
    throw new HttpError(response.status, response.headers.get("X-Budgeting-Error"));
  if (response.headers.get("content-type")?.includes("json"))
    return response.json();
  return undefined as T;
}
export function isNetworkError(error: unknown) {
  return (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "TimeoutError")
  );
}
export function message(error: unknown) {
  return isNetworkError(error)
    ? "Sem resposta do servidor. Confira a conexão."
    : error instanceof Error
      ? error.message
      : "Não foi possível concluir.";
}
