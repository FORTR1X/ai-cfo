"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MobileNav from "@/components/mobile-nav";
import { apiFetch, getBudgetsStatus, type BudgetStatus } from "@/lib/api";
import { formatMoney, useCurrency, CURRENCIES } from "@/lib/currency";

const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];

type BudgetItem = {
  category: string;
  monthly_limit: number | string;
  month: string;
};


function monthToDate(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

function getCurrentMonth() {
  const now = new Date();
  return monthToDate(now.getFullYear(), now.getMonth());
}

export default function BudgetsPage() {
  const router = useRouter();
  const { currency, setCurrency } = useCurrency();

  const [month, setMonth] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);

  useEffect(() => {
    if (!calendarOpen) return;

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
  }, [calendarOpen]);
  const [calendarYear, setCalendarYear] = useState(2026);
  const [budgets, setBudgets] = useState<BudgetItem[]>([]);
  const [statuses, setStatuses] = useState<BudgetStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingCategory, setDeletingCategory] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [category, setCategory] = useState("");
  const [limit, setLimit] = useState("");

  useEffect(() => {
    const current = getCurrentMonth();
    setMonth(current);
    setCalendarYear(Number(current.slice(0, 4)));

    if (!sessionStorage.getItem("ai_cfo_access_token")) {
      router.replace("/login");
    }
  }, [router]);

  const loadBudgets = useCallback(async () => {
    if (!month) return;
    setLoading(true);
    setError("");
    try {
      const [budgetData, statusData] = await Promise.all([
        apiFetch<BudgetItem[]>(`/budgets?month=${encodeURIComponent(month)}`),
        getBudgetsStatus(month),
      ]);
      setBudgets(budgetData);
      setStatuses(statusData);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось загрузить бюджеты.";
      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [month, router]);

  useEffect(() => {
    if (!month || !sessionStorage.getItem("ai_cfo_access_token")) return;
    loadBudgets();
  }, [month, loadBudgets]);

  const monthParts = month.split("-");
  const selectedYear = Number(monthParts[0]);
  const selectedMonth = Number(monthParts[1]) - 1;
  const monthLabel =
    month && selectedMonth >= 0 && selectedMonth < 12
      ? `${MONTHS[selectedMonth]} ${selectedYear}`
      : "Выбрать месяц";

  const statusByCategory = useMemo(
    () => new Map(statuses.map((item) => [item.category, item])),
    [statuses]
  );

  const totalLimit = budgets.reduce((sum, item) => sum + Number(item.monthly_limit), 0);
  const totalSpent = budgets.reduce(
    (sum, item) => sum + Number(statusByCategory.get(item.category)?.spent ?? 0),
    0
  );
  const totalRemaining = totalLimit - totalSpent;
  const overBudgetCount = statuses.filter((item) => item.status === "exceeded").length;
  const warningCount = statuses.filter((item) => item.status === "warning").length;

  function selectMonth(index: number) {
    setMonth(monthToDate(calendarYear, index));
    setCalendarOpen(false);
  }

  function openCreateForm() {
    setCategory("");
    setLimit("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(item: BudgetItem) {
    setCategory(item.category);
    setLimit(String(item.monthly_limit));
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanCategory = category.trim();
    const numericLimit = Number(limit);

    if (!cleanCategory || !Number.isFinite(numericLimit) || numericLimit <= 0) {
      setError("Укажи категорию и месячный лимит больше нуля.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await apiFetch<BudgetItem>("/budgets", {
        method: "POST",
        body: JSON.stringify({
          category: cleanCategory,
          monthly_limit: numericLimit,
          month,
        }),
      });
      setShowForm(false);
      setCategory("");
      setLimit("");
      setSuccess("Бюджет сохранён.");
      await loadBudgets();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось сохранить бюджет.";
      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item: BudgetItem) {
    const confirmed = window.confirm(
      `Удалить бюджет «${item.category}» за ${monthLabel}? Это действие нельзя отменить.`
    );
    if (!confirmed) return;

    setDeletingCategory(item.category);
    setError("");
    setSuccess("");
    try {
      await apiFetch(
        `/budgets?category=${encodeURIComponent(item.category)}&month=${encodeURIComponent(month)}`,
        { method: "DELETE" }
      );
      setSuccess(`Бюджет «${item.category}» удалён.`);
      await loadBudgets();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось удалить бюджет.";
      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setError(message);
    } finally {
      setDeletingCategory(null);
    }
  }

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
            { label: "Операции", href: "/transactions" },
            { label: "Бюджеты", href: "/budgets", active: true },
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

      <section className="min-w-0 flex-1 p-6 md:p-10">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-400">Планирование расходов</p>
            <h1 className="mt-1 text-3xl font-bold">Бюджеты</h1>
            <p className="mt-2 text-sm text-slate-500">
              Устанавливайте лимиты и следите за расходами в течение месяца.
            </p>
          </div>

          <div className="ml-auto flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            <label className="flex min-h-11 w-full items-center justify-between gap-2 text-sm text-slate-400 sm:w-auto sm:justify-start">
              <span>Валюта</span>
              <select value={currency} onChange={(event) => setCurrency(event.target.value as "RUB" | "EUR" | "USD")} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 text-sm text-white outline-none transition hover:border-emerald-400 focus:border-emerald-400" aria-label="Выбор валюты">
                {CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
              </select>
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setCalendarOpen((open) => !open)}
                aria-expanded={calendarOpen}
                className="flex min-h-11 w-full items-center justify-between gap-4 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white transition hover:border-emerald-400 sm:w-auto sm:min-w-48"
              >
                <span>{monthLabel}</span>
                <span className="text-emerald-400">▾</span>
              </button>

              {calendarOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 sm:contents" onClick={() => setCalendarOpen(false)}><div role="dialog" aria-modal="true" aria-label="Выбор месяца" onClick={(event) => event.stopPropagation()} className="relative max-h-[calc(100dvh-2rem)] w-full max-w-xs overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl sm:absolute sm:right-0 sm:z-50 sm:mt-2 sm:w-72 sm:max-w-none">
                  <div className="mb-5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCalendarYear((year) => year - 1)}
                      className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
                      aria-label="Предыдущий год"
                    >
                      ‹
                    </button>
                    <span className="font-semibold">{calendarYear}</span>
                    <button
                      type="button"
                      onClick={() => setCalendarYear((year) => year + 1)}
                      className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
                      aria-label="Следующий год"
                    >
                      ›
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {MONTHS.map((name, index) => {
                      const active = selectedYear === calendarYear && selectedMonth === index;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => selectMonth(index)}
                          className={`rounded-lg px-2 py-3 text-xs transition ${
                            active
                              ? "bg-emerald-400 font-semibold text-slate-950"
                              : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                          }`}
                        >
                          {name}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCalendarOpen(false)}
                    className="mt-4 w-full rounded-lg border border-slate-700 py-2 text-xs text-slate-400 hover:bg-slate-800"
                  >
                    Закрыть
                  </button>
                </div></div>
              )}
            </div>

            <button
              type="button"
              onClick={openCreateForm}
              className="min-h-12 w-full rounded-xl bg-emerald-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 sm:w-auto"
            >
              + Создать бюджет
            </button>
          </div>
        </header>

        {error && (
          <div role="alert" className="mb-6 rounded-xl border border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-300">
            {error}
          </div>
        )}
        {success && (
          <div role="status" className="mb-6 rounded-xl border border-emerald-900 bg-emerald-950/30 p-4 text-sm text-emerald-300">
            {success}
          </div>
        )}

        {showForm && (
          <section className="mb-6 rounded-2xl border border-emerald-500/30 bg-slate-900 p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Бюджет на месяц</h2>
                <p className="mt-1 text-sm text-slate-500">{monthLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-white"
                aria-label="Закрыть форму"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm text-slate-400">
                Категория
                <input
                  required
                  maxLength={100}
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  placeholder="Например, Продукты"
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white outline-none focus:border-emerald-400"
                />
              </label>
              <label className="text-sm text-slate-400">
                Лимит на месяц ({currency === "RUB" ? "₽" : currency === "EUR" ? "€" : "$"})
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={limit}
                  onChange={(event) => setLimit(event.target.value)}
                  placeholder="Например, 400"
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-white outline-none focus:border-emerald-400"
                />
              </label>
              <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:justify-end sm:gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-12 w-full rounded-xl bg-emerald-400 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-50 sm:w-auto"
                >
                  {saving ? "Сохраняю..." : "Сохранить бюджет"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-12 w-full rounded-xl border border-slate-700 px-5 py-3 text-sm text-slate-300 hover:bg-slate-800 sm:w-auto"
                >
                  Отмена
                </button>
              </div>
            </form>
          </section>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">
            Загружаем бюджеты...
          </div>
        ) : (
          <>
            <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-sm text-slate-400">Общий лимит</p>
                <p className="mt-3 text-2xl font-semibold">{formatMoney(totalLimit, currency)}</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-sm text-slate-400">Уже потрачено</p>
                <p className="mt-3 text-2xl font-semibold text-rose-400">{formatMoney(totalSpent, currency)}</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-sm text-slate-400">Осталось по лимитам</p>
                <p className={`mt-3 text-2xl font-semibold ${totalRemaining < 0 ? "text-rose-400" : "text-emerald-400"}`}>
                  {formatMoney(totalRemaining, currency)}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-sm text-slate-400">Требуют внимания</p>
                <p className="mt-3 text-2xl font-semibold text-amber-400">{warningCount + overBudgetCount}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {overBudgetCount} превышено · {warningCount} предупреждений
                </p>
              </div>
            </section>

            {budgets.length === 0 ? (
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-400/10 text-2xl text-emerald-400">
                  ◷
                </div>
                <h2 className="mt-4 text-lg font-semibold">Бюджеты пока не созданы</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
                  Установите лимиты для важных категорий расходов. AI CFO будет показывать, сколько уже потрачено и какой запас остался.
                </p>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="mt-5 rounded-xl bg-emerald-400 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-300"
                >
                  Создать первый бюджет
                </button>
              </section>
            ) : (
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Исполнение бюджетов</h2>
                    <p className="mt-1 text-sm text-slate-500">Фактические расходы и прогноз до конца месяца</p>
                  </div>
                  <span className="text-sm text-slate-500">{budgets.length} катег.</span>
                </div>

                <div className="space-y-7">
                  {budgets.map((budget) => {
                    const status = statusByCategory.get(budget.category);
                    const spent = Number(status?.spent ?? 0);
                    const budgetLimit = Number(budget.monthly_limit);
                    const percent = budgetLimit > 0 ? (spent / budgetLimit) * 100 : 0;
                    const state = status?.status ?? "normal";
                    const barColor =
                      state === "exceeded"
                        ? "bg-rose-400"
                        : state === "warning"
                          ? "bg-amber-400"
                          : "bg-emerald-400";
                    const statusLabel =
                      state === "exceeded"
                        ? "Лимит превышен"
                        : state === "warning"
                          ? "Близко к лимиту"
                          : "В пределах бюджета";

                    return (
                      <article key={budget.category} className="border-b border-slate-800 pb-6 last:border-0 last:pb-0">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="font-medium">{budget.category}</h3>
                            <p className={`mt-1 text-xs ${
                              state === "exceeded"
                                ? "text-rose-400"
                                : state === "warning"
                                  ? "text-amber-400"
                                  : "text-emerald-400"
                            }`}>
                              {statusLabel}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold">{formatMoney(spent, currency)} <span className="font-normal text-slate-500">/ {formatMoney(budgetLimit, currency)}</span></p>
                            <p className="mt-1 text-xs text-slate-500">
                              {percent.toFixed(1)}% использовано
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
                          />
                        </div>

                        <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
                          <div>
                            <p className="text-xs text-slate-500">Остаток</p>
                            <p className={`mt-1 font-medium ${budgetLimit - spent < 0 ? "text-rose-400" : "text-slate-200"}`}>
                              {formatMoney(budgetLimit - spent, currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Прогноз на месяц</p>
                            <p className="mt-1 font-medium text-slate-200">
                              {status?.forecast == null ? "—" : formatMoney(status.forecast, currency)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">Рекомендация</p>
                            <p className="mt-1 text-xs leading-5 text-slate-300">
                              {status?.recommendation || "Продолжайте следить за расходами."}
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditForm(budget)}
                            className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 transition hover:bg-slate-800"
                          >
                            Изменить лимит
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(budget)}
                            disabled={deletingCategory === budget.category}
                            className="rounded-lg border border-rose-900/70 px-3 py-2 text-xs text-rose-300 transition hover:bg-rose-950/50 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingCategory === budget.category ? "Удаляю..." : "Удалить"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}

        <p className="mt-5 text-center text-xs text-slate-600">
          Данные рассчитаны по операциям выбранного месяца. Суммы отображаются в выбранной валюте.
        </p>
      </section>
    </main>
  );
}
