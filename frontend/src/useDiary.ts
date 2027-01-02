import { useCallback, useEffect, useRef, useState } from "react";
import { api, HttpError, isNetworkError, message, type Session } from "./api";
import {
  assertCurrent,
  change,
  forgetSnapshot,
  revoke,
  current,
  markerKey,
  same,
  saveSnapshot,
  snapshot,
  type Marker,
} from "./storage";
import { entryKind, type Expense, type Snapshot } from "./domain";
import { fallbackCategoryIcon, normalizeCategoryIcon } from "./categoryIcons";

type CategoryResponse = string | { name: string; icon?: string | null };

function normalizeCategories(raw: CategoryResponse[]) {
  const categories: string[] = [];
  const categoryIcons: Record<string, string> = {};
  for (const entry of raw) {
    if (typeof entry === "string") {
      categories.push(entry);
      categoryIcons[entry] = fallbackCategoryIcon(entry);
    } else if (entry && typeof entry.name === "string") {
      categories.push(entry.name);
      categoryIcons[entry.name] =
        normalizeCategoryIcon(entry.icon) ?? fallbackCategoryIcon(entry.name);
    }
  }
  return { categories, categoryIcons };
}

const offlineNotice = "Consulta offline. Reconecte para registrar ou atualizar lançamentos.";
const pendingSyncNotice = "A sincronização do histórico está pendente.";

function isTemporaryReadFailure(error: unknown) {
  return (
    isNetworkError(error) ||
    (error instanceof HttpError && error.status >= 500 && error.status < 600)
  );
}

const nonAccessConflictCodes = new Set([
  "expense-retry-conflict",
  "category-already-exists",
  "category-in-use",
]);

function isAccessRejection(error: unknown) {
  return error instanceof HttpError && (
    error.status === 401 || error.status === 403 ||
    (error.status === 409 && !nonAccessConflictCodes.has(error.code ?? ""))
  );
}

function isLogoutTokenRejected(error: unknown) {
  return error instanceof HttpError && (error.status === 401 || error.status === 403);
}

async function readDiary<T>(path: string, headers: Record<string, string>) {
  try {
    return { ok: true as const, value: await api<T>(path, { headers }) };
  } catch (error) {
    // An access rejection must win even if the other read already failed.
    if (isAccessRejection(error)) throw error;
    return { ok: false as const, error };
  }
}

export function useDiary() {
  const [marker, setMarker] = useState<Marker | null>(null);
  const [data, setData] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(true);
  const [online, setOnline] = useState(false);
  const [voice, setVoice] = useState<boolean | null>(null);
  const [notice, setNotice] = useState("");
  const csrf = useRef<{ epoch: string; token: string } | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const pendingSync = useRef<Marker | null>(null);
  const jobs = useRef(0);
  const adopt = (next: Marker | null) => {
    if (!next || !same(next, markerRef.current)) setVoice(null);
    if (!same(next, markerRef.current)) {
      pendingSync.current = null;
      setData(null);
    }
    markerRef.current = next;
    setMarker(next);
  };
  const task = useCallback(async <T>(run: () => Promise<T>) => {
    jobs.current++;
    setBusy(true);
    try {
      return await navigator.locks.request("budgeting-session", run);
    } finally {
      jobs.current--;
      setBusy(jobs.current !== 0);
    }
  }, []);
  async function discardSession(active: Marker) {
    assertCurrent(active);
    csrf.current = null;
    adopt(null);
    setOnline(false);
    await change(active, null);
  }
  async function finishLogout(active: Marker, token: string) {
    csrf.current = { epoch: active.epoch, token };
    await api("logout", {
      method: "POST",
      headers: { "X-CSRF-TOKEN": token },
    }).catch((error: unknown) => {
      if (isLogoutTokenRejected(error)) csrf.current = null;
      throw error;
    });
    csrf.current = null;
    await change(active, null);
    setVoice(null);
    setNotice("");
    setOnline(true);
  }
  async function showOfflineCopy(active: Marker | null, error: unknown) {
    setOnline(false);
    if (active && same(active, pendingSync.current)) {
      assertCurrent(active);
      setNotice(pendingSyncNotice);
      return;
    }
    const stored = active && !active.pending ? await snapshot(active) : null;
    if (active?.pending) await forgetSnapshot(active);
    assertCurrent(active);
    adopt(active?.pending ? null : active);
    setData(stored ?? null);
    if (error instanceof HttpError && error.authRateLimited) {
      setNotice(stored
        ? "Muitas solicitações. O histórico está disponível apenas para consulta. Aguarde e tente atualizar."
        : error.message);
      return;
    }
    const temporaryNotice = stored
      ? "Serviço temporariamente indisponível. O histórico está disponível apenas para consulta."
      : "Serviço temporariamente indisponível. Tente novamente.";
    setNotice(isNetworkError(error) ? offlineNotice : temporaryNotice);
  }
  async function load(active: Marker) {
    assertCurrent(active);
    const headers = { "X-Account-ID": active.user };
    const [expenses, categories] = await Promise.all([
      readDiary<Expense[]>("expenses", headers),
      readDiary<CategoryResponse[]>("categories", headers),
    ]).catch(async (error: unknown) => {
      await discardSession(active);
      throw error;
    });
    assertCurrent(active);
    if (!expenses.ok && !isTemporaryReadFailure(expenses.error))
      throw expenses.error;
    if (!categories.ok) throw categories.error;
    if (!expenses.ok) throw expenses.error;
    const normalized = normalizeCategories(categories.value);
    const next: Snapshot = {
      expenses: expenses.value,
      categories: normalized.categories,
      categoryIcons: normalized.categoryIcons,
      syncedAt: new Date().toISOString(),
    };
    if (same(active, pendingSync.current)) {
      pendingSync.current = null;
      setNotice("");
    }
    setData(next);
    try {
      await saveSnapshot(active, next);
    } catch (error) {
      assertCurrent(active);
      setNotice(
        "Os dados estão atualizados. Falhou a gravação da cópia offline neste aparelho.",
      );
    }
  }
  const refresh = useCallback(async (rejectedMarker?: Marker) => {
    try {
      await task(async () => {
        let active = current();
        if (!same(active, markerRef.current)) adopt(null);
        if (active?.pending && csrf.current?.epoch === active.epoch) {
          try {
            await finishLogout(active, csrf.current.token);
            return;
          } catch (err) {
            if (!isLogoutTokenRejected(err)) throw err;
          }
        }
        let session: Session;
        try {
          session = await api<Session>("session");
        } catch (err) {
          if (
            active && !active.pending &&
            (isAccessRejection(err) || same(active, rejectedMarker ?? null))
          ) {
            await discardSession(active);
            active = null;
          }
          if (!isTemporaryReadFailure(err) && !(err instanceof HttpError && err.authRateLimited)) throw err;
          await showOfflineCopy(active, err);
          return;
        }
        assertCurrent(active);
        if (active?.pending) {
          if (session.user === active.user) {
            await finishLogout(active, session.csrf);
            return;
          }
          active = await change(active, null);
        }
        if (active?.user !== (session.user ?? undefined)) {
          adopt(null);
          active = await change(active, session.user);
        }
        adopt(active);
        setVoice(active ? Boolean(session.voice) : null);
        csrf.current = active ? { epoch: active.epoch, token: session.csrf } : null;
        if (!active || !same(active, pendingSync.current)) setNotice("");
        if (active) {
          try {
            await load(active);
          } catch (error) {
            if (!isTemporaryReadFailure(error) && !same(active, pendingSync.current)) throw error;
            await showOfflineCopy(active, error);
            return;
          }
        }
        setOnline(true);
      });
    } catch (err) {
      setOnline(false);
      adopt(null);
      setNotice(message(err));
    }
  }, [task]);

  useEffect(() => {
    const reload = (e: StorageEvent) => {
      if (e.key !== markerKey && e.key !== null) return;
      if (!same(current(), markerRef.current)) {
        adopt(null);
        setOnline(false);
        void refresh();
      }
    };
    const visible = () => {
      if (!document.hidden) {
        if (!same(current(), markerRef.current)) adopt(null);
        void refresh();
      }
    };
    const offline = () => {
      setOnline(false);
      setNotice(pendingSync.current ? pendingSyncNotice : offlineNotice);
    };
    const reconnect = () => void refresh();
    void refresh();
    addEventListener("storage", reload);
    addEventListener("online", reconnect);
    addEventListener("offline", offline);
    addEventListener("pageshow", visible);
    document.addEventListener("visibilitychange", visible);
    return () => {
      removeEventListener("storage", reload);
      removeEventListener("online", reconnect);
      removeEventListener("offline", offline);
      removeEventListener("pageshow", visible);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);
  async function login(email: string, password: string) {
    await task(async () => {
      const active = current();
      if (active?.pending)
        throw new Error("Reconecte e sincronize a saída antes de entrar.");
      const session = await api<Session>("session");
      assertCurrent(active);
      if (session.user)
        throw new Error(
          "Há uma sessão ativa. Atualize a página antes de entrar.",
        );
      try {
        await api("login", {
          method: "POST",
          headers: { "X-CSRF-TOKEN": session.csrf },
          body: new URLSearchParams({ username: email, password }),
        });
      } catch (error) {
        if (error instanceof HttpError && error.status === 401)
          throw new Error("E-mail ou senha inválidos.");
        throw error;
      }
    });
    await refresh();
  }
  async function redeemInvite(token: string, email: string, password: string) {
    await task(async () => {
      const active = current();
      if (active?.pending)
        throw new Error("Reconecte e sincronize a saída antes de entrar.");
      const session = await api<Session>("session");
      assertCurrent(active);
      if (session.user)
        throw new Error(
          "Há uma sessão ativa. Atualize a página antes de entrar.",
        );
      await api("invites/redeem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-TOKEN": session.csrf,
        },
        body: JSON.stringify({ token, email, password }),
      });
    });
    await login(email, password);
  }
  async function logout() {
    const active = markerRef.current;
    if (!active) return;
    adopt(null);
    setOnline(false);
    setData(null);
    try {
      // Hide the offline copy before the user can close the tab during logout.
      revoke(active);
    } catch (error) {
      setNotice(message(error));
      return;
    }
    await refresh();
  }
  async function retrySync() {
    const active = pendingSync.current;
    if (!active) return;
    try {
      await task(async () => {
        if (!same(active, pendingSync.current) || !same(active, current())) return;
        try {
          await load(active);
          assertCurrent(active);
          setOnline(true);
        } catch (error) {
          if (isAccessRejection(error)) throw error;
          if (same(active, current())) await showOfflineCopy(active, error);
        }
      });
    } catch (error) {
      if (isAccessRejection(error)) await refresh(active);
    }
  }
  async function mutate<T>(
    path: string,
    method: string,
    body?: BodyInit,
    apply?: (data: Snapshot, result: T) => Snapshot,
  ) {
    const active = markerRef.current;
    if (!active || !online) throw new Error("Reconecte para continuar.");
    try {
      return await task(async () => {
        assertCurrent(active);
        const session = csrf.current;
        if (session?.epoch !== active.epoch) throw new Error("Sua sessão mudou. Atualize a página.");
        const headers: Record<string, string> = {
          "X-CSRF-TOKEN": session.token,
          "X-Account-ID": active.user,
        };
        if (typeof body === "string")
          headers["Content-Type"] = "application/json";
        const result = await api<T>(path, { method, body, headers }).catch(async (error: unknown) => {
          if (error instanceof HttpError && (
            error.status === 401 || (error.status === 409 && error.code === "account-mismatch")
          )) {
            await discardSession(active);
          }
          throw error;
        });
        assertCurrent(active);
        if (apply) {
          pendingSync.current = active;
          setData((previous) => previous && apply(previous, result));
          // Keep the follow-up read serialized with the session without delaying confirmation.
          void retrySync();
        }
        return result;
      });
    } catch (error) {
      if (isAccessRejection(error)) await refresh(active);
      throw error;
    }
  }
  function saveExpense(expense: Expense, editing: boolean) {
    const payload: Expense = {
      ...expense,
      kind: entryKind(expense),
      paymentMethod: expense.paymentMethod ?? null,
    };
    return mutate<Expense>(
      editing ? "expenses/" + expense.id : "expenses",
      editing ? "PUT" : "POST",
      JSON.stringify(payload),
      (previous, saved) => ({
        ...previous,
        expenses: [...previous.expenses.filter((row) => row.id !== saved.id), saved],
      }),
    );
  }
  function saveInstallments(input: {
    id: string;
    description: string;
    totalAmount: number;
    date: string;
    category: string;
    installments: number;
  }) {
    return mutate<Expense[]>(
      "expenses/installments",
      "POST",
      JSON.stringify({ ...input, paymentMethod: "credit" }),
      (previous, saved) => {
        const savedIds = new Set(saved.map((row) => row.id));
        return {
          ...previous,
          expenses: [
            ...previous.expenses.filter((row) => !savedIds.has(row.id)),
            ...saved,
          ],
        };
      },
    );
  }
  function convertExpenseToInstallments(input: {
    id: string;
    description: string;
    totalAmount: number;
    date: string;
    category: string;
    installments: number;
  }) {
    return mutate<Expense[]>(
      `expenses/${input.id}/installments`,
      "PUT",
      JSON.stringify({
        id: input.id,
        description: input.description,
        totalAmount: input.totalAmount,
        date: input.date,
        category: input.category,
        installments: input.installments,
        paymentMethod: "credit",
      }),
      (previous, saved) => {
        const savedIds = new Set(saved.map((row) => row.id));
        return {
          ...previous,
          expenses: [
            ...previous.expenses.filter((row) => row.id !== input.id && !savedIds.has(row.id)),
            ...saved,
          ],
        };
      },
    );
  }
  function deleteExpense(id: string) {
    return mutate<void>("expenses/" + id, "DELETE", undefined, (previous) => ({
      ...previous,
      expenses: previous.expenses.filter((expense) => expense.id !== id),
    }));
  }
  function deleteInstallmentGroup(groupId: string) {
    return mutate<void>(
      "expenses/installments/" + encodeURIComponent(groupId),
      "DELETE",
      undefined,
      (previous) => ({
        ...previous,
        expenses: previous.expenses.filter((expense) => expense.installmentGroup !== groupId),
      }),
    );
  }
  async function createCategory(name: string, icon?: string) {
    const trimmed = name.trim();
    const payload = icon ? { name: trimmed, icon } : { name: trimmed };
    const created = await mutate<{ name: string; icon?: string }>(
      "categories",
      "POST",
      JSON.stringify(payload),
      (previous, saved) => {
        const createdName = saved?.name ?? trimmed;
        const createdIcon =
          normalizeCategoryIcon(saved?.icon) ??
          normalizeCategoryIcon(icon) ??
          fallbackCategoryIcon(createdName);
        return {
          ...previous,
          categories: previous.categories.includes(createdName)
            ? previous.categories
            : [...previous.categories, createdName].sort((a, b) => a.localeCompare(b, "pt-BR")),
          categoryIcons: {
            ...(previous.categoryIcons ?? {}),
            [createdName]: createdIcon,
          },
        };
      },
    );
    const createdName = created?.name ?? trimmed;
    const createdIcon =
      normalizeCategoryIcon(created?.icon) ??
      normalizeCategoryIcon(icon) ??
      fallbackCategoryIcon(createdName);
    return { name: createdName, icon: createdIcon };
  }
  function updateCategoryIcon(name: string, icon: string) {
    return mutate<{ name: string; icon: string }>(
      "categories/" + encodeURIComponent(name),
      "PUT",
      JSON.stringify({ icon }),
      (previous, updated) => {
        const resolvedIcon =
          normalizeCategoryIcon(updated?.icon) ??
          normalizeCategoryIcon(icon) ??
          fallbackCategoryIcon(name);
        return {
          ...previous,
          categoryIcons: {
            ...(previous.categoryIcons ?? {}),
            [name]: resolvedIcon,
          },
        };
      },
    );
  }
  function deleteCategory(name: string) {
    return mutate<void>(
      "categories/" + encodeURIComponent(name),
      "DELETE",
      undefined,
      (previous) => {
        const nextIcons = { ...(previous.categoryIcons ?? {}) };
        delete nextIcons[name];
        return {
          ...previous,
          categories: previous.categories.filter((category) => category !== name),
          categoryIcons: nextIcons,
        };
      },
    );
  }
  return {
    marker, data, busy, online, voice, notice, refresh, retrySync, login, redeemInvite, logout, mutate,
    saveExpense, saveInstallments, convertExpenseToInstallments, deleteExpense, deleteInstallmentGroup,
    createCategory, updateCategoryIcon, deleteCategory,
    syncFailed: notice === pendingSyncNotice,
  };
}
