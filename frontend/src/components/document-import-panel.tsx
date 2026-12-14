"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, apiUpload, type TransactionItemInput } from "@/lib/api";
import { formatMoney } from "@/lib/currency";

type ImportCandidate = {
  type: "income" | "expense" | null;
  amount: number | null;
  currency: string;
  transaction_date: string | null;
  category: string | null;
  merchant: string | null;
  description: string;
  payment_method: string | null;
  status: "completed" | "pending" | "cancelled" | "unknown";
  confidence: "high" | "medium" | "low";
  notes: string[];
  is_transfer: boolean;
  items: TransactionItemInput[];
  items_total: number;
  unallocated_amount: number | null;
  possible_duplicate: boolean;
  possible_duplicate_id: string | null;
  possible_duplicate_category: string | null;
  possible_duplicate_description: string | null;
  possible_duplicate_has_items: boolean;
  attach_to_transaction_id: string | null;
  currency_matches_app: boolean;
  ready_to_save: boolean;
  included: boolean;
};

type PreviewResponse = {
  filename: string;
  currency: string;
  notice: string;
  transactions: Omit<ImportCandidate, "included">[];
};

type Props = {
  currency: "RUB" | "EUR" | "USD";
  onImported?: () => void;
};

const currencySymbols = { RUB: "₽", EUR: "€", USD: "$" };
const MONTHS = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function formatDateLabel(value: string | null) {
  if (!value) return "Выбрать дату";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day || month < 1 || month > 12) return "Выбрать дату";
  return `${day} ${MONTHS[month - 1].toLowerCase()} ${year}`;
}

export default function DocumentImportPanel({ currency, onImported }: Props) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [result, setResult] = useState("");
  const [activeDatePicker, setActiveDatePicker] = useState<number | null>(null);

  useEffect(() => {
    if (activeDatePicker === null) return;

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
  }, [activeDatePicker]);
  // Deterministic initial values keep server prerender and first client render identical.
  // The actual current month is set when the user opens a date picker.
  const [calendarYear, setCalendarYear] = useState(2000);
  const [calendarMonth, setCalendarMonth] = useState(0);

  const updateCandidate = (index: number, patch: Partial<ImportCandidate>) => {
    setCandidates((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  };

  const updateCandidateItem = (index: number, itemIndex: number, patch: Partial<TransactionItemInput>) => {
    setCandidates((current) => current.map((item, i) => i === index ? {
      ...item,
      items: item.items.map((entry, j) => j === itemIndex ? { ...entry, ...patch } : entry),
    } : item));
  };

  const handlePreview = async () => {
    if (!file) {
      setError("Сначала выбери изображение или PDF.");
      return;
    }
    setLoading(true);
    setError("");
    setResult("");
    setCandidates([]);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("currency", currency);
      const response = await apiUpload<PreviewResponse>(
        "/transactions/import/preview",
        body
      );
      setNotice(response.notice);
      setCandidates(
        response.transactions.map((item) => ({
          ...item,
          included:
            item.ready_to_save &&
            !item.possible_duplicate &&
            !item.is_transfer &&
            item.status === "completed",
        }))
      );
      if (response.transactions.length === 0) {
        setError("В документе не удалось найти операции. Попробуй другое фото или PDF.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось обработать документ.";
      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    const selected = candidates.filter((item) => item.included);
    if (selected.length === 0) {
      setError("Отметь хотя бы одну операцию для сохранения.");
      return;
    }
    const invalidIndex = selected.findIndex(
      (item) =>
        !item.type ||
        !item.amount ||
        item.amount <= 0 ||
        !item.transaction_date ||
        !item.category?.trim() ||
        item.status !== "completed" ||
        item.is_transfer ||
        item.currency !== currency ||
        item.items.reduce((sum, entry) => sum + Number(entry.amount || 0), 0) > (item.amount ?? 0) + 0.000001 ||
        item.items.some((entry) => !entry.name.trim() || !entry.category.trim() || !Number.isFinite(Number(entry.amount)) || Number(entry.amount) <= 0 || (entry.quantity != null && Number(entry.quantity) <= 0))
    );
    if (invalidIndex !== -1) {
      const item = selected[invalidIndex];
      const reasons = [
        !item.type ? "не выбран тип" : "",
        !item.amount || item.amount <= 0 ? "неверная сумма" : "",
        !item.transaction_date ? "не указана дата" : "",
        !item.category?.trim() ? "не указана категория" : "",
        item.status !== "completed" ? "статус не «Завершена»" : "",
        item.is_transfer ? "это внутренний перевод" : "",
        item.currency !== currency ? "валюта не совпадает с валютой приложения" : "",
        item.items.reduce((sum, entry) => sum + Number(entry.amount || 0), 0) > (item.amount ?? 0) + 0.000001 ? "сумма товаров превышает сумму операции" : "",
        item.items.some((entry) => !entry.name.trim() || !entry.category.trim() || Number(entry.amount) <= 0 || (entry.quantity != null && Number(entry.quantity) <= 0)) ? "проверь товарные позиции" : "",
      ].filter(Boolean);
      setError(`Операция ${candidates.indexOf(item) + 1} не готова к сохранению: ${reasons.join(", ")}.`);
      return;
    }
    if (selected.some((item) => item.attach_to_transaction_id && item.items.length === 0)) {
      setError("Для привязки чека к существующей операции нужны товарные позиции.");
      return;
    }
    if (!allowDuplicates && selected.some((item) => item.possible_duplicate && !item.attach_to_transaction_id)) {
      setError("Среди отмеченных операций есть возможный дубликат. Привяжи чек к найденной операции или включи подтверждение повторного сохранения, если это отдельная покупка.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const response = await apiFetch<{
        saved_count: number;
        attached_count: number;
        skipped_duplicates: number;
      }>("/transactions/import/confirm", {
        method: "POST",
        body: JSON.stringify({
          currency,
          allow_possible_duplicates: allowDuplicates,
          transactions: selected.map(({ included, possible_duplicate, currency_matches_app, ready_to_save, ...item }) => item),
        }),
      });
      setResult(
        `Добавлено новых операций: ${response.saved_count}. Детализация прикреплена к существующим: ${response.attached_count}. Пропущено дубликатов: ${response.skipped_duplicates}.`
      );
      setCandidates([]);
      setFile(null);
      onImported?.();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось сохранить операции.";
      if (message === "AUTH_REQUIRED") {
        router.replace("/login");
        return;
      }
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = candidates.filter((item) => item.included).length;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">Импорт из чека или выписки</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Загрузи фото, скриншот или PDF. AI распознает операции, а ты проверишь и подтвердишь их перед сохранением.
        </p>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm text-slate-300">
          Файл (PNG, JPG, WEBP или PDF, до 10 МБ)
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setCandidates([]);
              setError("");
              setResult("");
            }}
            className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-white"
          />
        </label>
        <button
          type="button"
          onClick={handlePreview}
          disabled={!file || loading}
          className="rounded-xl bg-indigo-500 px-5 py-3 text-sm font-medium text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Распознаю документ..." : "Распознать операции"}
        </button>
      </div>

      <p className="mt-3 text-xs text-slate-500">
        Валюта приложения: {currency} ({currencySymbols[currency]}). Суммы не конвертируются.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-rose-800 bg-rose-950/40 p-3 text-sm text-rose-300">
          {error}
        </div>
      )}
      {result && (
        <div className="mt-4 rounded-xl border border-emerald-800 bg-emerald-950/30 p-3 text-sm text-emerald-300">
          {result}
        </div>
      )}
      {notice && candidates.length > 0 && (
        <div className="mt-4 rounded-xl border border-amber-800/70 bg-amber-950/20 p-3 text-xs leading-5 text-amber-200">
          {notice}
        </div>
      )}

      {candidates.length > 0 && (
        <div className="mt-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-semibold">Найденные операции</h3>
              <p className="mt-1 text-xs text-slate-500">
                Отмечено для сохранения: {selectedCount} из {candidates.length}
              </p>
            </div>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={saving || selectedCount === 0}
              className="min-h-12 w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 sm:ml-auto sm:w-auto"
            >
              {saving ? "Сохраняю..." : "Добавить отмеченные операции"}
            </button>
          </div>

          <div className="space-y-4">
            {candidates.map((item, index) => {
              const needsReview =
                !item.type ||
                !item.amount ||
                item.amount <= 0 ||
                !item.transaction_date ||
                !item.category?.trim() ||
                item.status !== "completed" ||
                item.is_transfer ||
                item.currency !== currency ||
                item.items.reduce((sum, entry) => sum + Number(entry.amount || 0), 0) > (item.amount ?? 0) + 0.000001;
              const itemTotal = item.items.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
              const unallocated = Math.max(0, (item.amount ?? 0) - itemTotal);
              return (
                <article key={index} className="rounded-xl border border-slate-700 bg-slate-950/70 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={item.included}
                        onChange={(event) => updateCandidate(index, { included: event.target.checked })}
                        className="h-4 w-4 accent-emerald-400"
                      />
                      Операция {index + 1}
                    </label>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="rounded-full bg-slate-800 px-2.5 py-1 text-slate-300">
                        Уверенность: {item.confidence}
                      </span>
                      {item.possible_duplicate && (
                        <span className="rounded-full bg-amber-950 px-2.5 py-1 text-amber-300">
                          Возможный дубликат
                        </span>
                      )}
                      {needsReview && (
                        <span className="rounded-full bg-rose-950 px-2.5 py-1 text-rose-300">
                          Требует проверки
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-xs text-slate-400">
                      Статус операции
                      <select
                        value={item.status}
                        onChange={(event) => updateCandidate(index, { status: event.target.value as ImportCandidate["status"] })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      >
                        <option value="completed">Завершена</option>
                        <option value="pending">Ожидает</option>
                        <option value="cancelled">Отменена</option>
                        <option value="unknown">Неизвестен — нужна проверка</option>
                      </select>
                    </label>
                    <label className="text-xs text-slate-400">
                      Валюта операции
                      <select
                        value={item.currency}
                        onChange={(event) => updateCandidate(index, { currency: event.target.value, currency_matches_app: event.target.value === currency })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      >
                        <option value="RUB">RUB</option>
                        <option value="EUR">EUR</option>
                        <option value="USD">USD</option>
                        {!(["RUB", "EUR", "USD"] as string[]).includes(item.currency) && <option value={item.currency}>{item.currency}</option>}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 text-xs text-slate-400 sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={item.is_transfer}
                        onChange={(event) => updateCandidate(index, { is_transfer: event.target.checked })}
                        className="h-4 w-4 accent-emerald-400"
                      />
                      Это перевод между моими счетами
                    </label>
                    <label className="text-xs text-slate-400">
                      Тип
                      <select
                        value={item.type ?? ""}
                        onChange={(event) => updateCandidate(index, { type: (event.target.value || null) as ImportCandidate["type"] })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      >
                        <option value="">Не определён</option>
                        <option value="expense">Расход</option>
                        <option value="income">Доход</option>
                      </select>
                    </label>
                    <label className="text-xs text-slate-400">
                      Сумма
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={item.amount ?? ""}
                        onChange={(event) => updateCandidate(index, { amount: event.target.value ? Number(event.target.value) : null })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      />
                    </label>
                    <div className="relative text-xs text-slate-400">
                      <span>Дата</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeDatePicker === index) {
                            setActiveDatePicker(null);
                            return;
                          }
                          const selected = item.transaction_date?.split("-").map(Number);
                          const today = new Date();
                          setCalendarYear(selected?.[0] || today.getFullYear());
                          setCalendarMonth(selected ? selected[1] - 1 : today.getMonth());
                          setActiveDatePicker(index);
                        }}
                        aria-expanded={activeDatePicker === index}
                        className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-left text-sm text-white transition hover:border-emerald-400"
                      >
                        <span className={item.transaction_date ? "text-white" : "text-slate-500"}>
                          {formatDateLabel(item.transaction_date)}
                        </span>
                        <span className="text-emerald-400">▾</span>
                      </button>

                      {activeDatePicker === index && (
                        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 sm:contents" onClick={() => setActiveDatePicker(null)}><div role="dialog" aria-modal="true" aria-label="Выбор даты операции" onClick={(event) => event.stopPropagation()} className="relative max-h-[calc(100dvh-2rem)] w-full max-w-[340px] overflow-y-auto overscroll-contain rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl sm:absolute sm:left-0 sm:top-full sm:z-50 sm:mt-2 sm:w-72 sm:max-w-none">
                          <div className="mb-4 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => {
                                if (calendarMonth === 0) {
                                  setCalendarMonth(11);
                                  setCalendarYear((year) => year - 1);
                                } else {
                                  setCalendarMonth((month) => month - 1);
                                }
                              }}
                              className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
                              aria-label="Предыдущий месяц"
                            >
                              ‹
                            </button>
                            <span className="text-sm font-semibold text-white">
                              {MONTHS[calendarMonth]} {calendarYear}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (calendarMonth === 11) {
                                  setCalendarMonth(0);
                                  setCalendarYear((year) => year + 1);
                                } else {
                                  setCalendarMonth((month) => month + 1);
                                }
                              }}
                              className="rounded-lg px-3 py-2 text-lg text-slate-300 hover:bg-slate-800"
                              aria-label="Следующий месяц"
                            >
                              ›
                            </button>
                          </div>

                          <div className="mb-2 grid grid-cols-7 gap-1">
                            {WEEKDAYS.map((day) => (
                              <span key={day} className="py-1 text-center text-[11px] text-slate-500">
                                {day}
                              </span>
                            ))}
                          </div>
                          <div className="grid grid-cols-7 gap-1">
                            {Array.from(
                              { length: (new Date(calendarYear, calendarMonth, 1).getDay() + 6) % 7 },
                              (_, day) => <span key={`empty-${day}`} />
                            )}
                            {Array.from(
                              { length: new Date(calendarYear, calendarMonth + 1, 0).getDate() },
                              (_, day) => {
                                const date = day + 1;
                                const value = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
                                const selected = item.transaction_date === value;
                                const today = new Date();
                                const isToday =
                                  today.getFullYear() === calendarYear &&
                                  today.getMonth() === calendarMonth &&
                                  today.getDate() === date;
                                return (
                                  <button
                                    key={value}
                                    type="button"
                                    onClick={() => {
                                      updateCandidate(index, { transaction_date: value });
                                      setActiveDatePicker(null);
                                    }}
                                    className={`rounded-lg py-2 text-xs transition ${
                                      selected
                                        ? "bg-emerald-400 font-semibold text-slate-950"
                                        : isToday
                                          ? "border border-emerald-400/60 text-emerald-300 hover:bg-slate-800"
                                          : "text-slate-300 hover:bg-slate-800 hover:text-white"
                                    }`}
                                  >
                                    {date}
                                  </button>
                                );
                              }
                            )}
                          </div>
                          <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
                            <button
                              type="button"
                              onClick={() => {
                                updateCandidate(index, { transaction_date: null });
                                setActiveDatePicker(null);
                              }}
                              className="text-xs text-slate-400 hover:text-white"
                            >
                              Очистить
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveDatePicker(null)}
                              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                            >
                              Закрыть
                            </button>
                          </div>
                        </div></div>
                      )}
                    </div>
                    <label className="text-xs text-slate-400">
                      Категория
                      <input
                        value={item.category ?? ""}
                        onChange={(event) => updateCandidate(index, { category: event.target.value })}
                        placeholder="Укажи категорию"
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      />
                    </label>
                    <label className="text-xs text-slate-400 sm:col-span-2">
                      Магазин / отправитель
                      <input
                        value={item.merchant ?? ""}
                        onChange={(event) => updateCandidate(index, { merchant: event.target.value })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      />
                    </label>
                    <label className="text-xs text-slate-400 sm:col-span-2">
                      Описание
                      <input
                        value={item.description}
                        onChange={(event) => updateCandidate(index, { description: event.target.value })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      />
                    </label>
                  </div>

                  {item.type === "expense" && (
                    <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-medium text-slate-200">Товары в покупке</p>
                          <p className="mt-1 text-xs text-slate-500">Если чек без товарных строк, оставь список пустым.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateCandidate(index, { items: [...item.items, { name: "", normalized_name: "", category: item.category || "Продукты", unit: null, quantity: null, unit_price: null, amount: 0 }] })}
                          className="min-h-11 w-full rounded-lg border border-emerald-500/50 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-500/10 sm:w-auto"
                        >
                          + Добавить товар
                        </button>
                      </div>
                      {item.items.length > 0 && (
                        <div className="mt-3 space-y-2">
                          {item.items.map((entry, itemIndex) => (
                            <div
                              key={itemIndex}
                              className="grid min-w-0 grid-cols-1 items-start gap-3 rounded-lg border border-slate-800 p-3 sm:grid-cols-2 xl:grid-cols-12"
                            >
                              <label className="flex min-w-0 flex-col text-xs text-slate-400 sm:col-span-1 xl:col-span-2">
                                <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Товар</span>
                                <input value={entry.name} onChange={(event) => updateCandidateItem(index, itemIndex, { name: event.target.value, normalized_name: event.target.value.trim().toLocaleLowerCase("ru-RU") })} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white" />
                              </label>
                              <label className="flex min-w-0 flex-col text-xs text-slate-400 sm:col-span-1 xl:col-span-3">
                                <span title="Общее название для аналитики" className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Название для аналитики</span>
                                <input value={entry.normalized_name ?? ""} onChange={(event) => updateCandidateItem(index, itemIndex, { normalized_name: event.target.value })} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white" placeholder="Молоко" />
                              </label>
                              <label className="flex min-w-0 flex-col text-xs text-slate-400 sm:col-span-1 xl:col-span-2">
                                <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Категория товара</span>
                                <input value={entry.category} onChange={(event) => updateCandidateItem(index, itemIndex, { category: event.target.value })} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white" />
                              </label>
                              <label className="flex min-w-0 flex-col text-xs text-slate-400 sm:col-span-1 xl:col-span-1">
                                <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Ед. изм.</span>
                                <input value={entry.unit ?? ""} onChange={(event) => updateCandidateItem(index, itemIndex, { unit: event.target.value })} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white" placeholder="шт / л / кг" />
                              </label>
                              <label className="flex min-w-0 flex-col text-xs text-slate-400 sm:col-span-1 xl:col-span-1">
                                <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Количество</span>
                                <input type="number" min="0.001" step="0.001" value={entry.quantity ?? ""} onChange={(event) => updateCandidateItem(index, itemIndex, { quantity: event.target.value ? Number(event.target.value) : null })} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white" />
                              </label>
                              <div className="flex min-w-0 items-end gap-2 sm:col-span-2 xl:col-span-3">
                                <label className="flex min-w-0 flex-1 flex-col text-xs text-slate-400">
                                  <span className="mb-1 flex h-8 items-center whitespace-nowrap leading-none">Сумма</span>
                                  <input type="number" min="0.01" step="0.01" value={entry.amount || ""} onChange={(event) => updateCandidateItem(index, itemIndex, { amount: Number(event.target.value) || 0 })} className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-white" />
                                </label>
                                <button type="button" onClick={() => updateCandidate(index, { items: item.items.filter((_, j) => j !== itemIndex) })} className="mb-0 shrink-0 rounded-lg border border-rose-900/70 px-3 py-2 text-sm text-rose-300" aria-label="Удалить товар">×</button>
                              </div>
                            </div>
                          ))}
                          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-800 pt-2 text-xs">
                            <span className="text-slate-400">Распределено: {formatMoney(itemTotal, currency)}</span>
                            <span className={itemTotal > (item.amount ?? 0) ? "text-rose-300" : "text-slate-300"}>Не распределено: {formatMoney(unallocated, currency)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {item.possible_duplicate && item.possible_duplicate_id && item.type === "expense" && item.items.length > 0 && !item.possible_duplicate_has_items && (
                    <label className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-800/60 bg-emerald-950/20 p-3 text-xs leading-5 text-emerald-200">
                      <input
                        type="checkbox"
                        checked={item.attach_to_transaction_id === item.possible_duplicate_id}
                        onChange={(event) => updateCandidate(index, { attach_to_transaction_id: event.target.checked ? item.possible_duplicate_id : null })}
                        className="mt-0.5 accent-emerald-400"
                      />
                      <span>
                        Добавить товары к существующей операции — {item.possible_duplicate_category || "Расход"} · {item.possible_duplicate_description || "совпадают дата и сумма"}.
                        Это обновит детализацию найденной покупки, не создавая второй расход.
                      </span>
                    </label>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      Валюта: {item.currency}
                      {item.amount !== null && item.currency_matches_app
                        ? ` · ${formatMoney(item.amount, currency)}`
                        : ""}
                    </span>
                    <span>
                      {item.status === "cancelled"
                        ? "Операция отменена"
                        : item.status === "pending"
                          ? "Операция ещё не завершена"
                          : item.is_transfer
                            ? "Похоже на перевод между своими счетами"
                            : item.currency_matches_app
                              ? "Валюта совпадает"
                              : "Валюта отличается от валюты приложения"}
                    </span>
                  </div>
                  {item.notes.length > 0 && (
                    <ul className="mt-2 list-disc pl-5 text-xs text-amber-300">
                      {item.notes.map((note, noteIndex) => <li key={noteIndex}>{note}</li>)}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>

          {candidates.some((item) => item.possible_duplicate) && (
            <label className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-400">
              <input
                type="checkbox"
                checked={allowDuplicates}
                onChange={(event) => setAllowDuplicates(event.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              Всё равно сохранить отмеченные операции, даже если дата, сумма и тип совпадают с уже существующими. Проверяй внимательно.
            </label>
          )}
        </div>
      )}
    </section>
  );
}
