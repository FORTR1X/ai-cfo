"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MobileNav from "@/components/mobile-nav";
import {
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  Transaction,
  TransactionInput,
  TransactionItemInput,
} from "@/lib/api";
import { formatMoney, useCurrency, CURRENCIES } from "@/lib/currency";

const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];


const dateString = (year: number, month: number, day: number) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const today = () => {
  const d = new Date();
  return dateString(d.getFullYear(), d.getMonth(), d.getDate());
};

const emptyForm = (transactionDate = ""): TransactionInput => ({
  type: "expense",
  amount: 0,
  category: "",
  description: "",
  transaction_date: transactionDate,
});

function DatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open !== true) return;

    const scrollY = window.scrollY;
    const body = document.body;
    const previous = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
    };

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";

    return () => {
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.left = previous.left;
      body.style.right = previous.right;
      body.style.width = previous.width;
      body.style.overflow = previous.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [open]);
  const initial = value ? new Date(`${value}T00:00:00`) : null;
  const [calendarYear, setCalendarYear] = useState(initial?.getFullYear() ?? 2026);
  const [calendarMonth, setCalendarMonth] = useState(initial?.getMonth() ?? 0);
  const [todayKey, setTodayKey] = useState("");

  useEffect(() => {
    setTodayKey(today());
  }, []);

  useEffect(() => {
    if (!open || !value) return;
    const selected = new Date(`${value}T00:00:00`);
    setCalendarYear(selected.getFullYear());
    setCalendarMonth(selected.getMonth());
  }, [open, value]);

  const firstDay = new Date(calendarYear, calendarMonth, 1).getDay();
  const offset = (firstDay + 6) % 7;
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const cells = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);

  const selectedDate = value
    ? new Date(`${value}T00:00:00`)
    : null;

  const displayValue = value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "Выбрать дату";

  return (
    <div className="relative mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg border border-slate-700 bg-slate-950 p-3 text-left text-white transition hover:border-emerald-400"
      >
        <span>{displayValue}</span>
        <span className="text-emerald-400">▾</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 sm:contents" onClick={() => setOpen(false)}><div role="dialog" aria-modal="true" aria-label="Выбор даты" onClick={(event) => event.stopPropagation()} className="relative max-h-[calc(100dvh-2rem)] w-full max-w-[340px] overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl sm:absolute sm:left-0 sm:top-full sm:z-50 sm:mt-2 sm:w-[320px] sm:max-w-none">
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                const d = new Date(calendarYear, calendarMonth - 1, 1);
                setCalendarYear(d.getFullYear());
                setCalendarMonth(d.getMonth());
              }}
              aria-label="Предыдущий месяц"
              className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
            >
              ‹
            </button>
            <span className="font-semibold capitalize">
              {MONTHS[calendarMonth]} {calendarYear}
            </span>
            <button
              type="button"
              onClick={() => {
                const d = new Date(calendarYear, calendarMonth + 1, 1);
                setCalendarYear(d.getFullYear());
                setCalendarMonth(d.getMonth());
              }}
              aria-label="Следующий месяц"
              className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
            >
              ›
            </button>
          </div>

          <div className="mb-2 grid grid-cols-7 gap-1">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-2 text-center text-xs text-slate-500">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, index) => {
              if (day === null) {
                return <div key={`empty-${index}`} className="h-9" />;
              }
              const selected =
                selectedDate?.getFullYear() === calendarYear &&
                selectedDate?.getMonth() === calendarMonth &&
                selectedDate?.getDate() === day;
              const isToday = todayKey === dateString(calendarYear, calendarMonth, day);

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    onChange(dateString(calendarYear, calendarMonth, day));
                    setOpen(false);
                  }}
                  className={`h-9 rounded-lg text-sm transition ${
                    selected
                      ? "bg-emerald-400 font-semibold text-slate-950"
                      : isToday
                        ? "border border-emerald-500/60 text-emerald-300 hover:bg-slate-800"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => {
                onChange(today());
                setOpen(false);
              }}
              className="text-xs text-emerald-400 hover:text-emerald-300"
            >
              Сегодня
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Закрыть
            </button>
          </div>
        </div></div>
      )}
    </div>
  );
}

export default function TransactionsPage() {
  const router = useRouter();
  const { currency, setCurrency } = useCurrency();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [month, setMonth] = useState("");
  const [filterType, setFilterType] = useState("");
  const [form, setForm] = useState<TransactionInput>(emptyForm());
  const [items, setItems] = useState<TransactionItemInput[]>([]);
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
        filterType ? (filterType as "income" | "expense") : undefined
      );
      setTransactions(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось загрузить операции.";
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
    const initialDate = today();
    setMonth(`${initialDate.slice(0, 7)}-01`);
    setForm(emptyForm(initialDate));

    if (!sessionStorage.getItem("ai_cfo_access_token")) {
      router.replace("/login");
    }
  }, [router]);

  useEffect(() => {
    if (!month || !sessionStorage.getItem("ai_cfo_access_token")) return;
    loadTransactions();
  }, [month, loadTransactions]);

  const openNewForm = () => {
    setEditingId(null);
    setForm(emptyForm(today()));
    setItems([]);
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
    setItems((transaction.items ?? []).map(({ name, normalized_name, category, unit, quantity, unit_price, amount }) => ({
      name, normalized_name, category, unit, quantity: quantity == null ? null : Number(quantity),
      unit_price: unit_price == null ? null : Number(unit_price), amount: Number(amount),
    })));
    setShowForm(true);
    setError("");
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!form.category.trim() || form.amount <= 0 || !form.transaction_date) {
      setError("Укажи категорию, дату и сумму больше нуля.");
      return;
    }
    const validItems = items.filter((item) => item.name.trim() || item.category.trim() || item.amount > 0);
    if (validItems.some((item) => !item.name.trim() || !item.category.trim() || !Number.isFinite(item.amount) || item.amount <= 0 || (item.quantity != null && item.quantity <= 0))) {
      setError("Заполни название, категорию, сумму и проверь количество каждой добавленной товарной позиции.");
      return;
    }
    const allocated = validItems.reduce((sum, item) => sum + item.amount, 0);
    if (allocated > form.amount + 0.000001) {
      setError("Сумма товарных позиций превышает общую сумму операции.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload: TransactionInput = {
        ...form,
        category: form.category.trim(),
        description: form.description.trim(),
        items: form.type === "expense" ? validItems : [],
      };
      if (editingId) await updateTransaction(editingId, payload);
      else await createTransaction(payload);

      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm(today()));
      setItems([]);
      await loadTransactions();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось сохранить операцию.";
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
      `Удалить операцию «${transaction.category}» на ${formatMoney(transaction.amount, currency)}?`
    );
    if (!confirmed) return;
    setError("");
    try {
      await deleteTransaction(transaction.id);
      await loadTransactions();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось удалить операцию.";
      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setError(message);
    }
  };

  const allocatedItemsTotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const totalIncome = transactions
    .filter((t) => t.type === "income")
    .reduce((sum, t) => sum + Number(t.amount), 0);
  const totalExpenses = transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + Number(t.amount), 0);

  const monthLabel = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5, 7)) - 1
  ).toLocaleDateString("ru-RU", { month: "long", year: "numeric" });

  const changeMonth = (direction: number) => {
    const d = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)) - 1 + direction,
      1
    );
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
  };

  function logout() {
    sessionStorage.removeItem("ai_cfo_access_token");
    router.replace("/login");
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white lg:flex">
      <MobileNav />
      <aside className="hidden w-64 shrink-0 border-b border-slate-800 p-6 lg:block lg:min-h-screen lg:border-b-0 lg:border-r">
        <div className="mb-10 text-2xl font-bold tracking-tight">
          AI <span className="text-emerald-400">CFO</span>
        </div>
        <nav className="space-y-2 text-sm">
          {[
            { label: "Обзор", href: "/" },
            { label: "Операции", href: "/transactions", active: true },
            { label: "Бюджеты", href: "/budgets" },
            { label: "Отчёты", href: "/reports" },
            { label: "AI-советник", href: "/ai" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center rounded-xl border px-4 py-3 transition-all duration-200 ${item.href === "/ai" ? item.active ? "border-violet-300/40 bg-gradient-to-r from-violet-500/20 via-fuchsia-500/10 to-transparent font-semibold text-violet-200 shadow-[0_0_22px_rgba(168,85,247,0.12)]" : "border-violet-400/20 bg-violet-400/[0.04] text-violet-300 hover:border-violet-300/40 hover:bg-violet-400/10" : item.active ? "border-emerald-400/10 bg-emerald-400/10 text-emerald-400" : "border-transparent text-slate-400 hover:bg-slate-900 hover:text-white"}`}
            >
              {item.href === "/ai" && <span className={`mr-2 text-base ${item.active ? "animate-[aiSpark_2.8s_ease-in-out_infinite] text-violet-200" : "text-violet-300"}`}>✦</span>}
              {item.label}
              {item.href === "/ai" && !item.active && <span className="ml-auto rounded-full border border-violet-300/20 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-violet-300/80">AI</span>}
              {item.href === "/ai" && item.active && <span className="ml-auto h-1.5 w-1.5 animate-[aiPulse_2s_ease-in-out_infinite] rounded-full bg-violet-300" />}
            </Link>
          ))}
        </nav>
        <div className="mt-12 rounded-2xl border border-slate-800 p-4">
          <p className="text-sm text-slate-400">AI CFO</p>
          <p className="mt-2 text-sm">Ваш персональный финансовый помощник.</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="mt-6 w-full rounded-xl border border-slate-800 px-4 py-3 text-left text-sm text-slate-400 hover:bg-slate-900"
        >
          Выйти из аккаунта
        </button>
      </aside>
      <div className="mx-auto w-full max-w-7xl flex-1 px-5 py-8 md:px-8">
        <header className="mb-9 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/" className="mb-3 inline-block text-sm text-slate-400 transition hover:text-white">
              ← Вернуться к обзору
            </Link>
            <h1 className="text-3xl font-semibold tracking-tight">Операции</h1>
            <p className="mt-2 text-sm text-slate-400">Управление доходами и расходами</p>
          </div>
          <div className="ml-auto flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            <label className="flex min-h-11 w-full items-center justify-between gap-2 text-sm text-slate-400 sm:w-auto sm:justify-start">
              <span>Валюта</span>
              <select value={currency} onChange={(event) => setCurrency(event.target.value as "RUB" | "EUR" | "USD")} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none transition hover:border-emerald-400 focus:border-emerald-400" aria-label="Выбор валюты">
                {CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
              </select>
            </label>
            <Link href="/transactions/import" className="flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-700 px-5 py-3 text-center text-sm font-medium text-slate-200 transition hover:border-emerald-400 hover:text-white sm:w-auto">
              Импорт из файла
            </Link>
            <button onClick={openNewForm} className="min-h-12 w-full rounded-xl bg-indigo-500 px-5 py-3 text-sm font-medium text-white transition hover:bg-indigo-400 sm:w-auto">
            + Добавить операцию
            </button>
          </div>
        </header>

        <section className="mb-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Доходы за период</p>
            <p className="mt-2 text-2xl font-semibold text-emerald-400">{formatMoney(totalIncome, currency)}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Расходы за период</p>
            <p className="mt-2 text-2xl font-semibold text-rose-400">{formatMoney(totalExpenses, currency)}</p>
          </div>
        </section>

        <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center gap-3">
            <button onClick={() => changeMonth(-1)} className="rounded-lg border border-slate-700 px-3 py-2 hover:bg-slate-800" aria-label="Предыдущий месяц">←</button>
            <span className="min-w-36 text-center font-medium capitalize">{monthLabel}</span>
            <button onClick={() => changeMonth(1)} className="rounded-lg border border-slate-700 px-3 py-2 hover:bg-slate-800" aria-label="Следующий месяц">→</button>
          </div>
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-slate-200 outline-none">
            <option value="">Все операции</option>
            <option value="income">Только доходы</option>
            <option value="expense">Только расходы</option>
          </select>
        </section>

        {error && (
          <div className="mb-5 rounded-xl border border-rose-800 bg-rose-950/40 p-4 text-sm text-rose-300">{error}</div>
        )}

        {showForm && (
          <section className="mb-6 rounded-2xl border border-indigo-500/30 bg-slate-900 p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold">{editingId ? "Редактировать операцию" : "Новая операция"}</h2>
              <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-white" type="button">✕</button>
            </div>

            <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-slate-400">
                Тип операции
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as "income" | "expense" })} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white">
                  <option value="expense">Расход</option>
                  <option value="income">Доход</option>
                </select>
              </label>

              <label className="text-sm text-slate-400">
                Сумма ({currency === "RUB" ? "₽" : currency === "EUR" ? "€" : "$"})
                <input type="number" min="0.01" step="0.01" required value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white" placeholder="Например, 45.50" />
              </label>

              <label className="text-sm text-slate-400">
                Категория
                <input required maxLength={100} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white" placeholder="Например, продукты" />
              </label>

              <label className="block text-sm text-slate-400">
                Дата
                <DatePicker
                  value={form.transaction_date}
                  onChange={(value) => setForm({ ...form, transaction_date: value })}
                />
              </label>

              <label className="text-sm text-slate-400 sm:col-span-2">
                Описание
                <input maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white" placeholder="Необязательно" />
              </label>

              {form.type === "expense" && (
                <div className="sm:col-span-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-200">Детализация покупки (необязательно)</p>
                      <p className="mt-1 text-xs text-slate-500">Добавь товары, если хочешь анализировать расходы подробнее.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setItems((current) => [...current, {
                        name: "", normalized_name: "", category: form.category.trim() || "Продукты",
                        unit: null, quantity: null, unit_price: null, amount: 0,
                      }])}
                      className="min-h-11 w-full rounded-lg border border-emerald-500/50 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-500/10 sm:w-auto"
                    >
                      + Добавить товар
                    </button>
                  </div>
                  {items.length > 0 && (
                    <div className="mt-4 space-y-3">
                      {items.map((item, index) => (
                        <div
                          key={index}
                          className="grid min-w-0 grid-cols-1 items-start gap-3 rounded-lg border border-slate-800 p-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
                        >
                          <label className="flex min-w-0 flex-col text-xs text-slate-400">
                            <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Товар</span>
                            <input value={item.name} onChange={(e) => setItems((current) => current.map((entry, i) => i === index ? { ...entry, name: e.target.value, normalized_name: e.target.value.trim().toLocaleLowerCase("ru-RU") } : entry))} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white" placeholder="Например, молоко" />
                          </label>
                          <label className="flex min-w-0 flex-col text-xs text-slate-400">
                            <span title="Общее название для аналитики" className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Название для аналитики</span>
                            <input value={item.normalized_name ?? ""} onChange={(e) => setItems((current) => current.map((entry, i) => i === index ? { ...entry, normalized_name: e.target.value } : entry))} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white" placeholder="Молоко" />
                          </label>
                          <label className="flex min-w-0 flex-col text-xs text-slate-400">
                            <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Категория</span>
                            <input value={item.category} onChange={(e) => setItems((current) => current.map((entry, i) => i === index ? { ...entry, category: e.target.value } : entry))} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white" placeholder="Продукты" />
                          </label>
                          <label className="flex min-w-0 flex-col text-xs text-slate-400">
                            <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Ед. изм.</span>
                            <input value={item.unit ?? ""} onChange={(e) => setItems((current) => current.map((entry, i) => i === index ? { ...entry, unit: e.target.value } : entry))} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white" placeholder="шт / л / кг" />
                          </label>
                          <label className="flex min-w-0 flex-col text-xs text-slate-400">
                            <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Количество</span>
                            <input type="number" min="0.001" step="0.001" value={item.quantity ?? ""} onChange={(e) => setItems((current) => current.map((entry, i) => i === index ? { ...entry, quantity: e.target.value ? Number(e.target.value) : null } : entry))} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white" placeholder="Необязательно" />
                          </label>
                          <div className="flex min-w-0 items-end gap-2 sm:col-span-2 lg:col-span-3 xl:col-span-1">
                            <label className="flex min-w-0 flex-1 flex-col text-xs text-slate-400">
                              <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Сумма</span>
                              <input type="number" min="0.01" step="0.01" value={item.amount || ""} onChange={(e) => setItems((current) => current.map((entry, i) => i === index ? { ...entry, amount: Number(e.target.value) || 0 } : entry))} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white" />
                            </label>
                            <button type="button" onClick={() => setItems((current) => current.filter((_, i) => i !== index))} className="mb-0.5 flex h-[42px] w-10 shrink-0 items-center justify-center rounded-lg border border-rose-900/70 text-sm text-rose-300 hover:bg-rose-950/40" aria-label="Удалить товар">×</button>
                          </div>
                        </div>
                      ))}
                      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-800 pt-3 text-sm">
                        <span className="text-slate-400">Распределено: {formatMoney(allocatedItemsTotal, currency)}</span>
                        <span className={allocatedItemsTotal > form.amount ? "text-rose-300" : "text-slate-300"}>
                          Не распределено: {formatMoney(Math.max(0, form.amount - allocatedItemsTotal), currency)}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:justify-end sm:gap-3">
                <button type="submit" disabled={saving} className="min-h-12 w-full rounded-xl bg-indigo-500 px-5 py-3 text-sm font-medium text-white hover:bg-indigo-400 disabled:opacity-50 sm:w-auto">
                  {saving ? "Сохраняю..." : "Сохранить"}
                </button>
                <button type="button" onClick={() => setShowForm(false)} className="min-h-12 w-full rounded-xl border border-slate-700 px-5 py-3 text-sm text-slate-300 hover:bg-slate-800 sm:w-auto">
                  Отмена
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
          <div className="border-b border-slate-800 px-5 py-4"><h2 className="font-semibold">Список операций</h2></div>
          {loading ? (
            <p className="p-8 text-center text-sm text-slate-400">Загружаю операции...</p>
          ) : transactions.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-slate-300">Операций за этот период пока нет.</p>
              <button onClick={openNewForm} className="mt-4 text-sm text-indigo-400 hover:text-indigo-300">Добавить первую операцию →</button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {transactions.map((transaction) => (
                <article key={transaction.id} className="flex flex-col gap-4 px-5 py-4 transition hover:bg-slate-800/40 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg ${transaction.type === "income" ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"}`}>
                      {transaction.type === "income" ? "↙" : "↗"}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{transaction.category}</p>
                      <p className="mt-1 truncate text-sm text-slate-400">{transaction.description || "Без описания"}</p>
                      <p className="mt-1 text-xs text-slate-500">{new Date(`${transaction.transaction_date}T00:00:00`).toLocaleDateString("ru-RU")}</p>
                      {transaction.items?.length > 0 && (
                        <details className="mt-2 text-xs">
                          <summary className="cursor-pointer text-emerald-300">Товаров: {transaction.items.length} · Не распределено: {formatMoney(transaction.unallocated_amount ?? 0, currency)}</summary>
                          <div className="mt-2 space-y-1 border-l border-slate-700 pl-3">
                            {transaction.items.map((item) => (
                              <div key={item.id} className="flex justify-between gap-4 text-slate-400">
                                <span>{item.name} · {item.category}{item.quantity != null ? ` · ${item.quantity} ${item.unit || "ед."}` : ""}</span><span className="whitespace-nowrap">{formatMoney(item.amount, currency)}</span>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <p className={`whitespace-nowrap font-semibold ${transaction.type === "income" ? "text-emerald-400" : "text-rose-400"}`}>
                      {transaction.type === "income" ? "+" : "−"}{formatMoney(transaction.amount, currency)}
                    </p>
                    <div className="flex gap-2">
                      <button onClick={() => openEditForm(transaction)} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-700">Изменить</button>
                      <button onClick={() => handleDelete(transaction)} className="rounded-lg border border-rose-900/70 px-3 py-2 text-xs text-rose-400 hover:bg-rose-950/50">Удалить</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <p className="mt-5 text-center text-xs text-slate-500">
          Показаны операции за выбранный месяц. Суммы отображаются в выбранной валюте.
        </p>
      </div>
    </main>
  );
}
