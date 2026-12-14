"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MobileNav from "@/components/mobile-nav";
import { getMonthlyReport, getPurchaseTrends, getTransactions, type MonthlyReport, type PurchaseTrends, type Transaction } from "@/lib/api";
import { formatMoney, useCurrency, CURRENCIES } from "@/lib/currency";

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

function monthStart(offset = 0) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function shiftMonth(value: string, offset: number) {
  const [year, month] = value.split("-").map(Number);
  const d = new Date(year, month - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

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

function formatReportDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
}

export default function ReportsPage() {
  const router = useRouter();
  const { currency, setCurrency } = useCurrency();
  const [month, setMonth] = useState("");
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [purchaseTrends, setPurchaseTrends] = useState<PurchaseTrends | null>(null);
  const [trendMonths, setTrendMonths] = useState(6);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [categoryTransactions, setCategoryTransactions] = useState<Transaction[]>([]);
  const [categoryDetailsLoading, setCategoryDetailsLoading] = useState(false);
  const [categoryDetailsError, setCategoryDetailsError] = useState("");

  useEffect(() => {
    setMonth(monthStart());
    if (!sessionStorage.getItem("ai_cfo_access_token")) router.replace("/login");
  }, [router]);

  useEffect(() => {
    if (!month || !sessionStorage.getItem("ai_cfo_access_token")) return;
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const [data, trends] = await Promise.all([
          getMonthlyReport(month),
          getPurchaseTrends(trendMonths),
        ]);
        if (!cancelled) {
          setReport(data);
          setPurchaseTrends(trends);
        }
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "Не удалось загрузить отчёт.";
        if (message === "AUTH_REQUIRED") router.replace("/login");
        else setError(message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [month, router, refreshKey, trendMonths]);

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
      setCategoryDetailsError(err instanceof Error ? err.message : "Не удалось загрузить операции.");
    } finally {
      setCategoryDetailsLoading(false);
    }
  }

  function logout() {
    sessionStorage.removeItem("ai_cfo_access_token");
    router.replace("/login");
  }

  const [year, monthNumber] = month ? month.split("-").map(Number) : [0, 1];
  const monthLabel = month ? `${MONTHS[monthNumber - 1]} ${year}` : "Загрузка...";
  const totalExpenses = Number(report?.total_expenses ?? 0);
  const categories = report?.expenses_by_category ?? [];
  const maxCategory = Math.max(1, ...categories.map((item) => Number(item.amount)));

  return (
    <main className="min-h-screen bg-slate-950 text-white lg:flex">
      <MobileNav />
      <aside className="hidden w-64 shrink-0 border-b border-slate-800 p-6 lg:block lg:min-h-screen lg:border-b-0 lg:border-r">
        <div className="mb-10 text-2xl font-bold tracking-tight">AI <span className="text-emerald-400">CFO</span></div>
        <nav className="space-y-2 text-sm">
          {[
            { label: "Обзор", href: "/" },
            { label: "Операции", href: "/transactions" },
            { label: "Бюджеты", href: "/budgets" },
            { label: "Отчёты", href: "/reports", active: true },
            { label: "AI-советник", href: "/ai" },
          ].map((item) => <Link key={item.href} href={item.href} className={`flex items-center rounded-xl border px-4 py-3 transition-all duration-200 ${item.href === "/ai" ? item.active ? "border-violet-300/40 bg-gradient-to-r from-violet-500/20 via-fuchsia-500/10 to-transparent font-semibold text-violet-200 shadow-[0_0_22px_rgba(168,85,247,0.12)]" : "border-violet-400/20 bg-violet-400/[0.04] text-violet-300 hover:border-violet-300/40 hover:bg-violet-400/10" : item.active ? "border-emerald-400/10 bg-emerald-400/10 text-emerald-400" : "border-transparent text-slate-400 hover:bg-slate-900 hover:text-white"}`}>{item.href === "/ai" && <span className={`mr-2 text-base ${item.active ? "animate-[aiSpark_2.8s_ease-in-out_infinite] text-violet-200" : "text-violet-300"}`}>✦</span>}{item.label}{item.href === "/ai" && !item.active && <span className="ml-auto rounded-full border border-violet-300/20 px-2 py-0.5 text-[9px] font-semibold tracking-wider text-violet-300/80">AI</span>}{item.href === "/ai" && item.active && <span className="ml-auto h-1.5 w-1.5 animate-[aiPulse_2s_ease-in-out_infinite] rounded-full bg-violet-300" />}</Link>)}
        </nav>
        <div className="mt-12 rounded-2xl border border-slate-800 p-4"><p className="text-sm text-slate-400">AI CFO</p><p className="mt-2 text-sm">Ваш персональный финансовый помощник.</p></div>
        <button type="button" onClick={logout} className="mt-6 w-full rounded-xl border border-slate-800 px-4 py-3 text-left text-sm text-slate-400 hover:bg-slate-900">Выйти из аккаунта</button>
      </aside>

      <section className="min-w-0 flex-1 p-6 md:p-10">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-slate-400">Аналитика личных финансов</p>
            <h1 className="mt-1 text-3xl font-bold">Отчёты</h1>
            <p className="mt-2 text-sm text-slate-500">Доходы, расходы и структура трат за выбранный месяц.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-400"><span>Валюта</span><select value={currency} onChange={(e) => setCurrency(e.target.value as "RUB" | "EUR" | "USD")} className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-3 text-white">{CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 p-1">
              <button type="button" onClick={() => setMonth((v) => shiftMonth(v, -1))} disabled={!month} className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-800">←</button>
              <span className="min-w-32 text-center text-sm font-medium capitalize">{monthLabel}</span>
              <button type="button" onClick={() => setMonth((v) => shiftMonth(v, 1))} disabled={!month} className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-800">→</button>
            </div>
          </div>
        </header>

        {error && <div role="alert" className="mb-6 rounded-xl border border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-300">{error}<button onClick={() => setRefreshKey((value) => value + 1)} className="ml-3 underline">Повторить</button></div>}
        {loading ? <div className="rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center text-slate-400">Формируем отчёт...</div> : report ? <>
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">Баланс за месяц</p><p className={`mt-3 text-2xl font-semibold ${Number(report.balance) >= 0 ? "text-emerald-400" : "text-rose-400"}`}>{formatMoney(report.balance, currency)}</p><p className="mt-2 text-xs text-slate-500">Доходы минус расходы</p></div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">Всего доходов</p><p className="mt-3 text-2xl font-semibold text-emerald-400">{formatMoney(report.total_income, currency)}</p><p className="mt-2 text-xs text-slate-500">{monthLabel}</p></div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5"><p className="text-sm text-slate-400">Всего расходов</p><p className="mt-3 text-2xl font-semibold text-rose-400">{formatMoney(report.total_expenses, currency)}</p><p className="mt-2 text-xs text-slate-500">{monthLabel}</p></div>
          </section>

          <section className="mt-6 grid gap-6 xl:grid-cols-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 xl:col-span-3">
              <div className="mb-6 flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Расходы по категориям</h2><p className="mt-1 text-sm text-slate-500">Распределение трат за месяц</p></div><span className="text-sm text-slate-400">{categories.length} катег.</span></div>
              {categories.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">За этот месяц расходов пока нет.</p> : <div className="space-y-5">
                {categories.map((item) => {
                  const amount = Number(item.amount);
                  const percent = totalExpenses > 0 ? amount / totalExpenses * 100 : 0;
                  const isExpanded = expandedCategory === item.category;
                  const details = isExpanded ? categoryDetailsFor(categoryTransactions, item.category) : [];
                  return <div key={item.category}>
                    <button
                      type="button"
                      onClick={() => toggleCategoryDetails(item.category)}
                      aria-expanded={isExpanded}
                      className="mb-2 flex w-full items-center justify-between gap-3 rounded-lg text-left text-sm hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-200">
                        <span className={`text-xs text-slate-500 transition-transform ${isExpanded ? "rotate-90" : ""}`}>▶</span>
                        {item.category}
                      </span>
                      <span className="whitespace-nowrap text-slate-400">{formatMoney(amount, currency)} <span className="text-slate-600">({percent.toFixed(1)}%)</span></span>
                    </button>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.min(amount / maxCategory * 100, 100)}%` }} /></div>
                    {isExpanded && (
                      <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                        {categoryDetailsLoading ? (
                          <p className="py-3 text-center text-xs text-slate-500">Загружаем операции...</p>
                        ) : categoryDetailsError ? (
                          <p role="alert" className="py-3 text-xs text-rose-300">{categoryDetailsError}</p>
                        ) : details.length === 0 ? (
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
                                  <p className="mt-1 text-xs text-slate-500">{formatReportDate(entry.transaction.transaction_date)}</p>
                                </div>
                                <span className="whitespace-nowrap text-sm font-medium text-slate-200">{formatMoney(entry.amount, currency)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>;
                })}
              </div>}
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 xl:col-span-2">
              <h2 className="text-lg font-semibold">Итоги месяца</h2>
              <div className="mt-6 space-y-5">
                <div><div className="mb-2 flex justify-between text-sm"><span className="text-slate-400">Доходы</span><span className="text-emerald-400">{formatMoney(report.total_income, currency)}</span></div><div className="h-2 rounded-full bg-slate-800"><div className="h-2 rounded-full bg-emerald-400" style={{width: `${Number(report.total_income) + totalExpenses > 0 ? Number(report.total_income) / (Number(report.total_income) + totalExpenses) * 100 : 0}%`}} /></div></div>
                <div><div className="mb-2 flex justify-between text-sm"><span className="text-slate-400">Расходы</span><span className="text-rose-400">{formatMoney(report.total_expenses, currency)}</span></div><div className="h-2 rounded-full bg-slate-800"><div className="h-2 rounded-full bg-rose-400" style={{width: `${Number(report.total_income) + totalExpenses > 0 ? totalExpenses / (Number(report.total_income) + totalExpenses) * 100 : 0}%`}} /></div></div>
                <div className="border-t border-slate-800 pt-4"><p className="text-sm text-slate-400">Баланс месяца</p><p className="mt-2 text-2xl font-semibold">{formatMoney(report.balance, currency)}</p></div>
              </div>
              <p className="mt-6 text-xs leading-5 text-slate-500">Отчёт учитывает только операции, зарегистрированные в выбранном месяце. Валюта меняет отображаемый символ и формат, но не пересчитывает суммы.</p>
            </div>
          </section>

          <section className="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Повторяющиеся покупки</h2>
                <p className="mt-1 text-sm text-slate-500">Динамика расходов по конкретным товарам и полнота детализации чеков.</p>
              </div>
              <select value={trendMonths} onChange={(event) => setTrendMonths(Number(event.target.value))} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
                <option value={3}>3 месяца</option>
                <option value={6}>6 месяцев</option>
                <option value={12}>12 месяцев</option>
                <option value={24}>24 месяца</option>
              </select>
            </div>

            {purchaseTrends && (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <p className="text-xs text-slate-500">Детализировано товарами</p>
                    <p className="mt-2 text-xl font-semibold text-emerald-300">{Number(purchaseTrends.coverage_percent).toFixed(1)}%</p>
                    <p className="mt-1 text-xs text-slate-500">{formatMoney(purchaseTrends.itemized_amount, currency)}</p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <p className="text-xs text-slate-500">Не распределено</p>
                    <p className="mt-2 text-xl font-semibold">{formatMoney(purchaseTrends.unallocated_amount, currency)}</p>
                    <p className="mt-1 text-xs text-slate-500">Общие суммы без товарных строк</p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                    <p className="text-xs text-slate-500">Расходы за период</p>
                    <p className="mt-2 text-xl font-semibold">{formatMoney(purchaseTrends.total_expenses, currency)}</p>
                    <p className="mt-1 text-xs text-slate-500">Все покупки, без двойного учёта</p>
                  </div>
                </div>

                <div className="mt-6 overflow-x-auto">
                  {purchaseTrends.products.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">Пока нет покупок с товарной детализацией. Добавь товары к расходу вручную или загрузи подробный чек.</p>
                  ) : (
                    <table className="w-full min-w-[820px] text-left text-sm">
                      <thead className="border-b border-slate-800 text-xs text-slate-500">
                        <tr>
                          <th className="pb-3 pr-4 font-medium">Товар</th>
                          <th className="pb-3 pr-4 font-medium">Категория</th>
                          <th className="pb-3 pr-4 font-medium">Ед.</th>
                          <th className="pb-3 pr-4 text-right font-medium">За период</th>
                          <th className="pb-3 pr-4 text-right font-medium">Покупок</th>
                          <th className="pb-3 pr-4 text-right font-medium">Количество</th>
                          <th className="pb-3 pr-4 text-right font-medium">Средняя цена</th>
                          <th className="pb-3 text-right font-medium">Изменение к прошлому месяцу</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {purchaseTrends.products.map((product) => {
                          const change = Number(product.change_amount);
                          const percent = product.change_percent == null ? null : Number(product.change_percent);
                          return (
                            <tr key={product.normalized_name + product.category + (product.unit ?? "")}>
                              <td className="py-3 pr-4 font-medium text-slate-200">{product.name}</td>
                              <td className="py-3 pr-4 text-slate-400">{product.category}</td>
                              <td className="py-3 pr-4 text-slate-500">{product.unit || "—"}</td>
                              <td className="py-3 pr-4 text-right whitespace-nowrap">{formatMoney(product.total_amount, currency)}</td>
                              <td className="py-3 pr-4 text-right text-slate-400">{product.purchase_count}</td>
                              <td className="py-3 pr-4 text-right text-slate-400">{Number(product.total_quantity) > 0 ? Number(product.total_quantity).toLocaleString("ru-RU") : "—"}</td>
                              <td className="py-3 pr-4 text-right text-slate-400 whitespace-nowrap">{product.unit == null || product.average_unit_price == null ? "—" : formatMoney(product.average_unit_price, currency)}</td>
                              <td className="py-3 text-right whitespace-nowrap">
                                {percent == null ? <span className="text-slate-500">Нет базы для сравнения</span> : (
                                  <span className={change > 0 ? "text-rose-300" : change < 0 ? "text-emerald-300" : "text-slate-400"}>
                                    {change > 0 ? "+" : ""}{formatMoney(change, currency)} ({percent > 0 ? "+" : ""}{percent.toFixed(1)}%)
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
                <p className="mt-4 text-xs leading-5 text-slate-500">
                  Сравнение изменения — текущий месяц по сегодняшний день с предыдущим за те же календарные дни; для завершённых периодов сравниваются полные месяцы. Если в предыдущем периоде товара не было, процент не рассчитывается. Покрытие показывает долю расходов, подтверждённую товарными строками.
                </p>
              </>
            )}
          </section>
        </> : <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-slate-400">Нет данных для отображения.</div>}
      </section>
    </main>
  );
}
