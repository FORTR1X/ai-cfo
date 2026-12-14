"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiUpload } from "@/lib/api";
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
  possible_duplicate: boolean;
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

  const updateCandidate = (index: number, patch: Partial<ImportCandidate>) => {
    setCandidates((current) =>
      current.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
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
    const incomplete = selected.some(
      (item) =>
        !item.type ||
        !item.amount ||
        item.amount <= 0 ||
        !item.transaction_date ||
        !item.category?.trim() ||
        item.status !== "completed" ||
        item.is_transfer ||
        item.currency !== currency
    );
    if (incomplete) {
      setError("Проверь обязательные поля и валюту каждой отмеченной операции.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const response = await apiUpload<{
        saved_count: number;
        skipped_duplicates: number;
      }>(
        "/transactions/import/confirm",
        new FormData()
      ).catch(async () => {
        // Confirmation uses JSON rather than multipart.
        const apiUrl = process.env.NEXT_PUBLIC_API_URL;
        const token = sessionStorage.getItem("ai_cfo_access_token");
        if (!apiUrl || !token) throw new Error("AUTH_REQUIRED");
        const res = await fetch(`${apiUrl}/transactions/import/confirm`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            currency,
            allow_possible_duplicates: allowDuplicates,
            transactions: selected.map(({ included, possible_duplicate, currency_matches_app, ready_to_save, ...item }) => item),
          }),
        });
        if (res.status === 401) {
          sessionStorage.removeItem("ai_cfo_access_token");
          throw new Error("AUTH_REQUIRED");
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || "Не удалось сохранить операции.");
        return data;
      });
      setResult(
        `Сохранено операций: ${response.saved_count}. Пропущено возможных дубликатов: ${response.skipped_duplicates}.`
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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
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
              className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {saving ? "Сохраняю..." : "Подтвердить и сохранить"}
            </button>
          </div>

          <div className="space-y-4">
            {candidates.map((item, index) => {
              const blocked =
                item.status !== "completed" ||
                item.is_transfer ||
                !item.currency_matches_app;
              return (
                <article key={index} className="rounded-xl border border-slate-700 bg-slate-950/70 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={item.included}
                        disabled={blocked}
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
                      {blocked && (
                        <span className="rounded-full bg-rose-950 px-2.5 py-1 text-rose-300">
                          Требует проверки
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                    <label className="text-xs text-slate-400">
                      Дата
                      <input
                        type="date"
                        value={item.transaction_date ?? ""}
                        onChange={(event) => updateCandidate(index, { transaction_date: event.target.value || null })}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 text-sm text-white"
                      />
                    </label>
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
