"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MobileNav from "@/components/mobile-nav";
import {
  getMonthlyReport,
  getBudgetsStatus,
  getTransactions,
  type MonthlyReport,
  type BudgetStatus,
  type Transaction,
} from "@/lib/api";
import {
  formatMoney,
  useCurrency,
  CURRENCIES,
} from "@/lib/currency";

const MONTHS = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];


function categoryDetailsFor(transactions: Transaction[], category: string) {
  return transactions.flatMap((transaction) => {
    const items = transaction.items ?? [];
    if (items.length > 0) {
      const matchingItems = items.filter((item) => item.category === category);
      const details: { transaction: Transaction; amount: number; description: string }[] = [];
      if (matchingItems.length > 0) {
        details.push({
          transaction,
          amount: matchingItems.reduce((sum, item) => sum + Number(item.amount), 0),
          description: matchingItems.map((item) => item.name).join(", "),
        });
      }
      const unallocated = Number(transaction.unallocated_amount ?? 0);
      if (transaction.category === category && unallocated > 0.009) {
        details.push({
          transaction,
          amount: unallocated,
          description: "Нераспределённая часть покупки",
        });
      }
      return details;
    }
    if (transaction.category !== category) return [];
    return [{
      transaction,
      amount: Number(transaction.amount),
      description: transaction.description || "Без описания",
    }];
  });
}

function formatDashboardDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
}

function getCurrentMonth() {
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(),
  };
}

function monthToDate(year: number, month: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

export default function Home() {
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

  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [budgets, setBudgets] = useState<BudgetStatus[]>([]);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [categoryTransactions, setCategoryTransactions] = useState<Transaction[]>([]);
  const [categoryDetailsLoading, setCategoryDetailsLoading] = useState(false);
  const [categoryDetailsError, setCategoryDetailsError] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // Инициализируем текущий месяц только после загрузки компонента.
  useEffect(() => {
    const current = getCurrentMonth();

    setMonth(monthToDate(current.year, current.month));
    setCalendarYear(current.year);
  }, []);

  // Проверяем авторизацию.
  useEffect(() => {
    if (!sessionStorage.getItem("ai_cfo_access_token")) {
      router.replace("/login");
    }
  }, [router]);

  // Загружаем отчёт и бюджеты.
  useEffect(() => {
    if (!month) return;

    if (!sessionStorage.getItem("ai_cfo_access_token")) {
      router.replace("/login");
      return;
    }

    let cancelled = false;

    async function loadDashboard() {
      setLoading(true);
      setError("");

      try {
        const [reportData, budgetData] = await Promise.all([
          getMonthlyReport(month),
          getBudgetsStatus(month),
        ]);

        if (cancelled) return;

        setReport(reportData);
        setBudgets(budgetData);
      } catch (err) {
        if (cancelled) return;

        if (
          err instanceof Error &&
          err.message === "AUTH_REQUIRED"
        ) {
          router.replace("/login");
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Не удалось загрузить финансовые данные."
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      cancelled = true;
    };
  }, [month, router, refreshKey]);

  useEffect(() => {
    setExpandedCategory(null);
    setCategoryTransactions([]);
    setCategoryDetailsError("");
  }, [month]);

  async function toggleCategoryDetails(category: string) {
    if (expandedCategory === category) {
      setExpandedCategory(null);
      return;
    }
    setExpandedCategory(category);
    setCategoryDetailsError("");
    setCategoryDetailsLoading(true);
    try {
      const transactions = await getTransactions(month, "expense");
      setCategoryTransactions(transactions);
    } catch (err) {
      if (err instanceof Error && err.message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setCategoryDetailsError(err instanceof Error ? err.message : "Не удалось загрузить операции.");
    } finally {
      setCategoryDetailsLoading(false);
    }
  }

  function selectMonth(index: number) {
    setMonth(monthToDate(calendarYear, index));
    setCalendarOpen(false);
  }

  function logout() {
    sessionStorage.removeItem("ai_cfo_access_token");
    router.replace("/login");
  }

  const monthParts = month.split("-");
  const selectedYear = Number(monthParts[0]);
  const selectedMonth = Number(monthParts[1]) - 1;

  const monthLabel =
    month && selectedMonth >= 0 && selectedMonth < 12
      ? `${MONTHS[selectedMonth]} ${selectedYear}`
      : "Выбрать месяц";

  const recommendation = budgets.find(
    (budget) => budget.status !== "normal"
  )?.recommendation;

  return (
    <main className="min-h-screen bg-slate-950 text-white lg:flex">
      <MobileNav />
      {/* Боковое меню */}
      <aside className="hidden w-64 shrink-0 border-b border-slate-800 p-6 lg:block lg:min-h-screen lg:border-b-0 lg:border-r">
        <div className="mb-10 text-2xl font-bold tracking-tight">
          AI <span className="text-emerald-400">CFO</span>
        </div>

        <nav className="space-y-2 text-sm">
          {[
            { label: "Обзор", href: "/", active: true },
            { label: "Операции", href: "/transactions" },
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
          <p className="mt-2 text-sm">
            Ваш персональный финансовый помощник.
          </p>
        </div>

        <button
          type="button"
          onClick={logout}
          className="mt-6 w-full rounded-xl border border-slate-800 px-4 py-3 text-left text-sm text-slate-400 hover:bg-slate-900"
        >
          Выйти из аккаунта
        </button>
      </aside>

      {/* Основная область */}
      <section className="min-w-0 flex-1 p-6 md:p-10">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-400">Финансовая панель</p>
            <h1 className="mt-1 text-3xl font-bold">
              Обзор финансов
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Выбор валюты */}
            <label className="flex items-center gap-2 text-sm text-slate-400">
              <span>Валюта</span>
              <select
                value={currency}
                onChange={(event) =>
                  setCurrency(event.target.value as "RUB" | "EUR" | "USD")
                }
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none transition hover:border-emerald-400 focus:border-emerald-400"
                aria-label="Выбор валюты"
              >
                {CURRENCIES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Выбор месяца */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setCalendarOpen((open) => !open)}
                aria-expanded={calendarOpen}
                className="flex min-w-48 items-center justify-between gap-4 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white transition hover:border-emerald-400"
              >
                <span>{monthLabel}</span>
                <span className="text-emerald-400">▾</span>
              </button>

              {calendarOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 sm:contents" onClick={() => setCalendarOpen(false)}><div role="dialog" aria-modal="true" aria-label="Выбор месяца" onClick={(event) => event.stopPropagation()} className="relative max-h-[calc(100dvh-2rem)] w-full max-w-xs overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl sm:absolute sm:right-0 sm:z-50 sm:mt-2 sm:w-72 sm:max-w-none">
                  <div className="mb-5 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarYear((year) => year - 1)
                      }
                      className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
                      aria-label="Предыдущий год"
                    >
                      ‹
                    </button>

                    <span className="font-semibold">{calendarYear}</span>

                    <button
                      type="button"
                      onClick={() =>
                        setCalendarYear((year) => year + 1)
                      }
                      className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
                      aria-label="Следующий год"
                    >
                      ›
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {MONTHS.map((name, index) => {
                      const active =
                        selectedYear === calendarYear &&
                        selectedMonth === index;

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
          </div>
        </header>

        {/* Ошибка загрузки */}
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-300"
          >
            {error}
            <button
              type="button"
              onClick={() => setRefreshKey((value) => value + 1)}
              className="ml-3 underline"
            >
              Повторить
            </button>
          </div>
        )}

        {/* Загрузка */}
        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">
            Загружаем финансовые данные...
          </div>
        )}

        {/* Финансовая панель */}
        {!loading && report && (
          <>
            <div className="grid gap-5 md:grid-cols-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">
                  Баланс за месяц
                </p>
                <p className="mt-4 text-3xl font-bold">
                  {formatMoney(report.balance, currency)}
                </p>
                <p className="mt-3 text-sm text-slate-500">
                  Доходы минус расходы
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">Доходы</p>
                <p className="mt-4 text-3xl font-bold text-emerald-400">
                  {formatMoney(report.total_income, currency)}
                </p>
                <p className="mt-3 text-sm text-slate-500">
                  За {monthLabel}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">Расходы</p>
                <p className="mt-4 text-3xl font-bold text-rose-400">
                  {formatMoney(report.total_expenses, currency)}
                </p>
                <p className="mt-3 text-sm text-slate-500">
                  За {monthLabel}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-2">
              {/* Расходы по категориям */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <h2 className="mb-6 text-lg font-semibold">
                  Расходы по категориям
                </h2>

                {report.expenses_by_category.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Расходов за этот месяц пока нет.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {report.expenses_by_category.map((item) => {
                      const total = Number(report.total_expenses);
                      const percent =
                        total > 0
                          ? (Number(item.amount) / total) * 100
                          : 0;

                      return (
                        <div key={item.category}>
                          <button
                            type="button"
                            onClick={() => toggleCategoryDetails(item.category)}
                            aria-expanded={expandedCategory === item.category}
                            className="mb-2 flex w-full items-center justify-between gap-3 rounded-lg text-left text-sm hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
                          >
                            <span className="flex items-center gap-2 font-medium text-slate-200">
                              <span className={`text-xs text-slate-500 transition-transform ${expandedCategory === item.category ? "rotate-90" : ""}`}>▶</span>
                              {item.category}
                            </span>
                            <span className="whitespace-nowrap text-slate-400">
                              {formatMoney(item.amount, currency)}
                            </span>
                          </button>

                          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-emerald-400"
                              style={{
                                width: `${Math.min(percent, 100)}%`,
                              }}
                            />
                          </div>

                          {expandedCategory === item.category && (
                            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                              {categoryDetailsLoading ? (
                                <p className="py-3 text-center text-xs text-slate-500">Загружаем операции...</p>
                              ) : categoryDetailsError ? (
                                <p role="alert" className="py-3 text-xs text-rose-300">{categoryDetailsError}</p>
                              ) : (() => {
                                const details = categoryDetailsFor(categoryTransactions, item.category);
                                return details.length === 0 ? (
                                  <p className="py-3 text-xs text-slate-500">Операций с деталями в этой категории не найдено.</p>
                                ) : (
                                  <div className="divide-y divide-slate-800">
                                    {details.map((entry, index) => (
                                      <div key={`${entry.transaction.id}-${index}`} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-1 last:pb-1">
                                        <div className="min-w-0">
                                          <p className="text-sm font-medium text-slate-200">{entry.transaction.description || entry.description}</p>
                                          {entry.transaction.description && entry.description !== entry.transaction.description && (
                                            <p className="mt-1 break-words text-xs text-slate-400">{entry.description}</p>
                                          )}
                                          <p className="mt-1 text-xs text-slate-500">{formatDashboardDate(entry.transaction.transaction_date)}</p>
                                        </div>
                                        <span className="whitespace-nowrap text-sm font-medium text-slate-200">{formatMoney(entry.amount, currency)}</span>
                                      </div>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Бюджеты */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                <h2 className="mb-6 text-lg font-semibold">
                  Мои бюджеты
                </h2>

                {budgets.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    На этот месяц бюджеты ещё не созданы.
                  </p>
                ) : (
                  <div className="space-y-6">
                    {budgets.map((item) => {
                      const percent = Math.max(
                        0,
                        Number(item.usage_percent)
                      );

                      const barColor =
                        item.status === "exceeded"
                          ? "bg-rose-400"
                          : item.status === "warning"
                            ? "bg-amber-400"
                            : "bg-emerald-400";

                      return (
                        <div key={item.category}>
                          <div className="mb-2 flex justify-between gap-3 text-sm">
                            <span className="text-slate-300">
                              {item.category}
                            </span>
                            <span className="text-slate-400">
                              {formatMoney(item.spent, currency)} /{" "}
                              {formatMoney(item.limit, currency)}
                            </span>
                          </div>

                          <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{
                                width: `${Math.min(percent, 100)}%`,
                              }}
                            />
                          </div>

                          <p className="mt-2 text-xs text-slate-500">
                            Использовано: {percent.toFixed(1)}%
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Рекомендация */}
            <div className="mt-6 rounded-2xl border border-emerald-900 bg-emerald-950/30 p-6">
              <h2 className="mb-3 font-semibold text-emerald-400">
                ✦ Рекомендация по бюджетам
              </h2>
              <p className="text-sm leading-6 text-slate-300">
                {recommendation ||
                  "По текущим данным нет бюджетов, требующих особого внимания."}
              </p>
            </div>
          </>
        )}

        {!loading && !report && !error && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-400">
            Не удалось получить месячный отчёт.
          </div>
        )}
      </section>
    </main>
  );
}
