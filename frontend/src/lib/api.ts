
const API_URL = process.env.NEXT_PUBLIC_API_URL;

export type MonthlyReport = {
  month: string;
  total_income: number | string;
  total_expenses: number | string;
  balance: number | string;
  expenses_by_category: {
    category: string;
    amount: number | string;
  }[];
};

export type PurchaseTrendProduct = {
  normalized_name: string;
  name: string;
  category: string;
  unit: string | null;
  total_amount: number | string;
  purchase_count: number;
  total_quantity: number | string;
  average_unit_price: number | string | null;
  current_month_amount: number | string;
  previous_month_amount: number | string;
  change_amount: number | string;
  change_percent: number | string | null;
  monthly: { month: string; amount: number | string }[];
};

export type PurchaseTrends = {
  from_month: string;
  to_month: string;
  months: number;
  comparison_period: "month_to_date" | "full_month";
  comparison_through_day: number | null;
  total_expenses: number | string;
  itemized_amount: number | string;
  unallocated_amount: number | string;
  coverage_percent: number | string;
  products: PurchaseTrendProduct[];
};

export type BudgetStatus = {
  category: string;
  limit: number | string;
  spent: number | string;
  remaining: number | string;
  usage_percent: number;
  exceeded: boolean;
  forecast: number | string | null;
  forecast_exceeded: boolean;
  status: "normal" | "warning" | "exceeded";
  days_remaining: number;
  daily_limit: number | string;
  forecast_overrun: number | string;
  recommendation: string;
};

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (!API_URL) {
    throw new Error("Не задан NEXT_PUBLIC_API_URL.");
  }

  const token = sessionStorage.getItem("ai_cfo_access_token");

  if (!token) {
    throw new Error("AUTH_REQUIRED");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (response.status === 401) {
    sessionStorage.removeItem("ai_cfo_access_token");
    throw new Error("AUTH_REQUIRED");
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.detail || "Ошибка при обращении к серверу."
    );
  }

  return data as T;
}

export async function getMonthlyReport(
  month: string
): Promise<MonthlyReport> {
  return apiFetch<MonthlyReport>(
    `/reports/monthly?month=${encodeURIComponent(month)}`
  );
}

export async function getBudgetsStatus(
  month: string
): Promise<BudgetStatus[]> {
  return apiFetch<BudgetStatus[]>(
    `/budgets/status?month=${encodeURIComponent(month)}`
  );
}


export type TransactionItemInput = {
  name: string;
  normalized_name?: string | null;
  category: string;
  unit?: string | null;
  quantity?: number | null;
  unit_price?: number | null;
  amount: number;
};

export type TransactionItem = TransactionItemInput & { id: string };

export type Transaction = {
  id: string;
  type: "income" | "expense";
  amount: number | string;
  category: string;
  description: string;
  transaction_date: string;
  items: TransactionItem[];
  unallocated_amount: number | string;
};

export type TransactionInput = {
  type: "income" | "expense";
  amount: number;
  category: string;
  description: string;
  transaction_date: string;
  items?: TransactionItemInput[];
};

export async function getTransactions(
  month?: string,
  type?: "income" | "expense"
): Promise<Transaction[]> {
  const params = new URLSearchParams();

  if (month) params.set("month", month);
  if (type) params.set("type", type);

  const query = params.toString();

  return apiFetch<Transaction[]>(
    `/transactions/list${query ? `?${query}` : ""}`
  );
}

export async function createTransaction(
  transaction: TransactionInput
) {
  return apiFetch<{
    status: string;
    id: string;
  }>("/transactions", {
    method: "POST",
    body: JSON.stringify(transaction),
  });
}

export async function updateTransaction(
  id: string,
  transaction: TransactionInput
): Promise<{ status: string; id: string; message: string }> {
  return apiFetch(`/transactions/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: transaction.amount,
      type: transaction.type,
      category: transaction.category,
      description: transaction.description,
      transaction_date: transaction.transaction_date,
      items: transaction.items,
    }),
  });
}

export async function deleteTransaction(id: string) {
  return apiFetch<{
    status: string;
    id: string;
    message: string;
  }>(`/transactions/${id}`, {
    method: "DELETE",
  });
}


export async function apiUpload<T>(
  path: string,
  formData: FormData
): Promise<T> {
  if (!API_URL) {
    throw new Error("Не задан NEXT_PUBLIC_API_URL.");
  }

  const token = sessionStorage.getItem("ai_cfo_access_token");
  if (!token) {
    throw new Error("AUTH_REQUIRED");
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  if (response.status === 401) {
    sessionStorage.removeItem("ai_cfo_access_token");
    throw new Error("AUTH_REQUIRED");
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail || "Не удалось обработать файл.");
  }
  return data as T;
}

export async function getPurchaseTrends(months = 6): Promise<PurchaseTrends> {
  return apiFetch<PurchaseTrends>(`/reports/purchase-trends?months=${months}`);
}
