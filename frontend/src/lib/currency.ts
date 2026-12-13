
"use client";

import { useEffect, useState } from "react";

export type Currency = "RUB" | "EUR" | "USD";

export const CURRENCIES: {
  code: Currency;
  label: string;
  symbol: string;
}[] = [
  { code: "RUB", label: "Рубли (₽)", symbol: "₽" },
  { code: "EUR", label: "Евро (€)", symbol: "€" },
  { code: "USD", label: "Доллары ($)", symbol: "$" },
];

const STORAGE_KEY = "ai_cfo_currency";

export function formatMoney(
  value: number | string | null | undefined,
  currency: Currency = "RUB"
): string {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));
}

export function useCurrency() {
  const [currency, setCurrencyState] = useState<Currency>("RUB");

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved === "RUB" || saved === "EUR" || saved === "USD") {
      setCurrencyState(saved);
    }
  }, []);

  function setCurrency(value: Currency) {
    setCurrencyState(value);
    localStorage.setItem(STORAGE_KEY, value);
  }

  return { currency, setCurrency };
}
