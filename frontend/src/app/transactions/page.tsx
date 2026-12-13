
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  apiFetch,
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  Transaction,
  TransactionInput,
} from "@/lib/api";

const money = (value: number | string) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "EUR",
  }).format(Number(value));

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const currentMonth = () => today().slice(0, 7) + "-01";

const emptyForm = (): TransactionInput => ({
  type: "expense",
  amount: 0,
  category: "",
  description: "",
  transaction_date: today(),
});

export default function TransactionsPage() {
  const router = useRouter();

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [month, setMonth] = useState(currentMonth());
  const [filterType, setFilterType] = useState("");
  const [form, setForm] = useState<TransactionInput>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadTransactions = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await getTransactions(
        month,
        filterType
          ? (filterType as "income" | "expense")
          : undefined
      );
      setTransactions(data);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не удалось загрузить операции.";

      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }

      setError(message);
    } finally {
      setLoading(false);
    }
  }, [month, filterType, router]);

  useEffect(() => {
    const token = sessionStorage.getItem("ai_cfo_access_token");

    if (!token) {
      router.replace("/login");
      return;
    }

    loadTransactions();
  }, [loadTransactions, router]);

  const openNewForm = () => {
    setEditingId(null);
    setForm(emptyForm());
    setShowForm(true);
    setError("");
  };

  const openEditForm = (transaction: Transaction) => {
    setEditingId(transaction.id);
    setForm({
      type: transaction.type,
      amount: Number(transaction.amount),
      category: transaction.category,
      description: transaction.description || "",
      transaction_date: transaction.transaction_date,
    });
    setShowForm(true);
    setError("");
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!form.category.trim() || form.amount <= 0) {
      setError("Укажи категорию и сумму больше нуля.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload: TransactionInput = {
        ...form,
        category: form.category.trim(),
        description: form.description.trim(),
      };

      if (editingId) {
        await updateTransaction(editingId, payload);
      } else {
        await createTransaction(payload);
      }

      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm());
      await loadTransactions();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не удалось сохранить операцию.";

      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }

      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (transaction: Transaction) => {
    const confirmed = window.confirm(
      `Удалить операцию «${transaction.category}» на ${money(transaction.amount)}?`
    );

    if (!confirmed) return;

    setError("");

    try {
      await deleteTransaction(transaction.id);
      await loadTransactions();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Не удалось удалить операцию.";

      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }

      setError(message);
    }
  };

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const totalExpenses = transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const monthLabel = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)) - 1
  ).toLocaleDateString("ru-RU", {
    month: "long",
    year: "numeric",
  });

  const changeMonth = (direction: number) => {
    const d = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)) - 1 + direction,
      1
    );

    setMonth(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`
    );
  };

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">
        <header className="mb-9 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/"
              className="mb-3 inline-block text-sm text-slate-400 transition hover:text-white"
            >
              ← Вернуться к обзору
            </Link>
            <h1 className="text-3xl font-semibold tracking-tight">
              Операции
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Управление доходами и расходами
            </p>
          </div>

          <button
            onClick={openNewForm}
            className="rounded-xl bg-indigo-500 px-5 py-3 text-sm font-medium text-white transition hover:bg-indigo-400"
          >
            + Добавить операцию
          </button>
        </header>

        <section className="mb-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Доходы за период</p>
            <p className="mt-2 text-2xl font-semibold text-emerald-400">
              {money(totalIncome)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Расходы за период</p>
            <p className="mt-2 text-2xl font-semibold text-rose-400">
              {money(totalExpenses)}
            </p>
          </div>
        </section>

        <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => changeMonth(-1)}
              className="rounded-lg border border-slate-700 px-3 py-2 hover:bg-slate-800"
              aria-label="Предыдущий месяц"
            >
              ←
            </button>

            <span className="min-w-36 text-center font-medium capitalize">
              {monthLabel}
            </span>

            <button
              onClick={() => changeMonth(1)}
              className="rounded-lg border border-slate-700 px-3 py-2 hover:bg-slate-800"
              aria-label="Следующий месяц"
            >
              →
            </button>
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-slate-200 outline-none"
          >
            <option value="">Все операции</option>
            <option value="income">Только доходы</option>
            <option value="expense">Только расходы</option>
          </select>
        </section>

        {error && (
          <div className="mb-5 rounded-xl border border-rose-800 bg-rose-950/40 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}

        {showForm && (
          <section className="mb-6 rounded-2xl border border-indigo-500/30 bg-slate-900 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold">
                {editingId ? "Редактировать операцию" : "Новая операция"}
              </h2>
              <button
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-white"
                type="button"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-slate-400">
                Тип операции
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      type: e.target.value as "income" | "expense",
                    })
                  }
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"
                >
                  <option value="expense">Расход</option>
                  <option value="income">Доход</option>
                </select>
              </label>

              <label className="text-sm text-slate-400">
                Сумма (€)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={form.amount || ""}
                  onChange={(e) =>
                    setForm({ ...form, amount: Number(e.target.value) })
                  }
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"
                  placeholder="Например, 45.50"
                />
              </label>

              <label className="text-sm text-slate-400">
                Категория
                <input
                  required
                  maxLength={100}
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"
                  placeholder="Например, продукты"
                />
              </label>

              <label className="text-sm text-slate-400">
                Дата
                <input
                  type="date"
                  required
                  value={form.transaction_date}
                  onChange={(e) =>
                    setForm({ ...form, transaction_date: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"
                />
              </label>

              <label className="text-sm text-slate-400 sm:col-span-2">
                Описание
                <input
                  maxLength={500}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white"
                  placeholder="Необязательно"
                />
              </label>

              <div className="flex flex-wrap gap-3 sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-500 px-5 py-3 text-sm font-medium text-white hover:bg-indigo-400 disabled:opacity-50"
                >
                  {saving ? "Сохраняю..." : "Сохранить"}
                </button>

                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-slate-700 px-5 py-3 text-sm text-slate-300 hover:bg-slate-800"
                >
                  Отмена
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-5 py-4">
            <h2 className="font-semibold">Список операций</h2>
          </div>

          {loading ? (
            <p className="p-8 text-center text-sm text-slate-400">
              Загружаю операции...
            </p>
          ) : transactions.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-slate-300">Операций за этот период пока нет.</p>
              <button
                onClick={openNewForm}
                className="mt-4 text-sm text-indigo-400 hover:text-indigo-300"
              >
                Добавить первую операцию →
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {transactions.map((transaction) => (
                <article
                  key={transaction.id}
                  className="flex flex-col gap-4 px-5 py-4 transition hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg ${
                        transaction.type === "income"
                          ? "bg-emerald-500/10 text-emerald-400"
                          : "bg-rose-500/10 text-rose-400"
                      }`}
                    >
                      {transaction.type === "income" ? "↙" : "↗"}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {transaction.category}
                      </p>
                      <p className="mt-1 truncate text-sm text-slate-400">
                        {transaction.description || "Без описания"}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(
                          `${transaction.transaction_date}T00:00:00`
                        ).toLocaleDateString("ru-RU")}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <p
                      className={`whitespace-nowrap font-semibold ${
                        transaction.type === "income"
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }`}
                    >
                      {transaction.type === "income" ? "+" : "−"}
                      {money(transaction.amount)}
                    </p>

                    <div className="flex gap-2">
                      <button
                        onClick={() => openEditForm(transaction)}
                        className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-700"
                      >
                        Изменить
                      </button>
                      <button
                        onClick={() => handleDelete(transaction)}
                        className="rounded-lg border border-rose-900/70 px-3 py-2 text-xs text-rose-400 hover:bg-rose-950/50"
                      >
                        Удалить
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <p className="mt-5 text-center text-xs text-slate-500">
          Показаны операции за выбранный месяц. Все суммы указаны в евро.
        </p>
      </div>
    </main>
  );
}
