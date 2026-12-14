
import json
import os
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from fastapi import Depends, FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from openai import OpenAIError

from app.models import (
    Transaction,
    Budget,
    BudgetCreate,
    BudgetResponse,
    CategoryExpense,
    MonthlyReport,
)
from app.finance import (
    calculate_balance,
    calculate_category_expenses,
    check_budget,
    calculate_budget_status,
)
from app.database import get_connection
from app.auth import get_current_user, LoginRequest, login_user
from app.ai_service import ask_ai
from app.ai_context import get_financial_context
from app.document_import import router as document_import_router


app = FastAPI(title="AI CFO API")
app.include_router(document_import_router)

# Frontend origins are comma-separated in the environment.
# Local development defaults are intentionally limited to localhost.
FRONTEND_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,  # Authentication uses Bearer tokens, not cookies.
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)


# -------------------------
# REQUEST MODELS
# -------------------------

class AIChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class AIFinancialReviewRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    month: date
    currency: str = Field(default="RUB", pattern="^(RUB|EUR|USD)$")


# -------------------------
# HELPERS
# -------------------------

def get_transactions(current_user: dict):
    """Получает исходные финансовые операции пользователя без товарного разбиения."""
    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT type, amount, category, description, transaction_date
                FROM public.transactions
                ORDER BY transaction_date, created_at
            """)
            rows = cur.fetchall()

    return [
        Transaction(
            type=row[0],
            amount=row[1],
            category=row[2],
            description=row[3] or "",
            transaction_date=row[4],
        )
        for row in rows
    ]


def get_expense_allocations(current_user: dict):
    """Разбивает расходы на товарные категории и остаток, не меняя родительские операции."""
    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT 'expense', i.amount, i.category, t.description, t.transaction_date
                FROM public.transactions t
                JOIN public.transaction_items i ON i.transaction_id = t.id
                WHERE t.type = 'expense'
                UNION ALL
                SELECT 'expense',
                       t.amount - COALESCE(items.allocated, 0),
                       t.category, t.description, t.transaction_date
                FROM public.transactions t
                LEFT JOIN (
                    SELECT transaction_id, SUM(amount) AS allocated
                    FROM public.transaction_items
                    WHERE user_id = %s
                    GROUP BY transaction_id
                ) items ON items.transaction_id = t.id
                WHERE t.type = 'expense'
                  AND t.amount > COALESCE(items.allocated, 0)
                ORDER BY 5
            """, (current_user["sub"],))
            rows = cur.fetchall()

    return [
        Transaction(
            type=row[0],
            amount=row[1],
            category=row[2],
            description=row[3] or "",
            transaction_date=row[4],
        )
        for row in rows
    ]


def validate_transaction_items(transaction: Transaction):
    items = transaction.items or []
    if items and transaction.type != "expense":
        raise HTTPException(status_code=422, detail="Детализация товарами доступна только для расходов.")
    if any(not item.name.strip() or not item.category.strip() for item in items):
        raise HTTPException(status_code=422, detail="У каждой товарной позиции должны быть указаны название и категория.")
    allocated = sum((item.amount for item in items), Decimal("0"))
    if allocated > transaction.amount:
        raise HTTPException(
            status_code=422,
            detail=f"Сумма товарных позиций ({allocated}) превышает сумму операции ({transaction.amount}).",
        )


def save_transaction_items(cur, transaction_id, user_id, items):
    cur.execute("DELETE FROM public.transaction_items WHERE transaction_id = %s", (transaction_id,))
    for item in items:
        name = item.name.strip()
        normalized_name = (item.normalized_name.strip() if item.normalized_name and item.normalized_name.strip() else name.casefold())
        unit_price = (
            (item.amount / item.quantity).quantize(Decimal("0.01"))
            if item.quantity and item.unit else item.unit_price
        )
        cur.execute("""
            INSERT INTO public.transaction_items
                (transaction_id, user_id, name, normalized_name, category, unit, quantity, unit_price, amount)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            transaction_id, user_id, name[:160], normalized_name[:160],
            item.category.strip()[:100], item.unit.strip()[:20] if item.unit and item.unit.strip() else None, item.quantity, unit_price, item.amount,
        ))


def normalize_month(value: date) -> date:
    """Приводит дату к первому дню месяца."""
    return date(value.year, value.month, 1)


def next_month(value: date) -> date:
    """Возвращает первый день следующего месяца."""
    if value.month == 12:
        return date(value.year + 1, 1, 1)

    return date(value.year, value.month + 1, 1)


# -------------------------
# HOME
# -------------------------

@app.get("/")
def home():
    return {"message": "AI CFO is running"}


# -------------------------
# TRANSACTIONS
# -------------------------

@app.get("/transactions/list")
def list_transactions_detailed(
    month: date | None = Query(default=None),
    transaction_type: str | None = Query(default=None, alias="type"),
    current_user: dict = Depends(get_current_user),
):
    """Получает операции пользователя с ID и фильтрами."""

    if transaction_type not in (None, "income", "expense"):
        raise HTTPException(
            status_code=400,
            detail="Тип операции должен быть income или expense.",
        )

    query = """
        SELECT id, type, amount, category, description, transaction_date
        FROM public.transactions
        WHERE 1 = 1
    """
    params = []

    if month is not None:
        month_start = normalize_month(month)
        month_end = next_month(month_start)

        query += """
            AND transaction_date >= %s
            AND transaction_date < %s
        """
        params.extend([month_start, month_end])

    if transaction_type is not None:
        query += " AND type = %s"
        params.append(transaction_type)

    query += " ORDER BY transaction_date DESC, created_at DESC"

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute(query, params)
            rows = cur.fetchall()
            ids = [row[0] for row in rows]
            items_by_transaction = {str(value): [] for value in ids}
            if ids:
                cur.execute("""
                    SELECT transaction_id, id, name, normalized_name, category, unit, quantity, unit_price, amount
                    FROM public.transaction_items
                    WHERE transaction_id = ANY(%s)
                    ORDER BY created_at, id
                """, (ids,))
                for item_row in cur.fetchall():
                    items_by_transaction[str(item_row[0])].append({
                        "id": str(item_row[1]),
                        "name": item_row[2],
                        "normalized_name": item_row[3],
                        "category": item_row[4],
                        "unit": item_row[5],
                        "quantity": item_row[6],
                        "unit_price": item_row[7],
                        "amount": item_row[8],
                    })

    result = []
    for row in rows:
        items = items_by_transaction[str(row[0])]
        allocated = sum((Decimal(str(item["amount"])) for item in items), Decimal("0"))
        result.append({
            "id": str(row[0]),
            "type": row[1],
            "amount": row[2],
            "category": row[3],
            "description": row[4] or "",
            "transaction_date": row[5],
            "items": items,
            "unallocated_amount": max(Decimal("0"), Decimal(str(row[2])) - allocated),
        })
    return result


@app.put("/transactions/{transaction_id}")
def update_transaction(
    transaction_id: UUID,
    transaction: Transaction,
    current_user: dict = Depends(get_current_user),
):
    """Обновляет операцию и, если передано поле items, её детализацию."""
    validate_transaction_items(transaction)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            if transaction.items is None:
                cur.execute("""
                    SELECT COALESCE(SUM(amount), 0), COUNT(*)
                    FROM public.transaction_items
                    WHERE transaction_id = %s
                """, (str(transaction_id),))
                existing_items_total, existing_items_count = cur.fetchone()
                if existing_items_count and transaction.type != "expense":
                    raise HTTPException(status_code=422, detail="Сначала удали детализацию товаров, чтобы изменить тип операции на доход.")
                if Decimal(existing_items_total) > transaction.amount:
                    raise HTTPException(status_code=422, detail="Новая сумма операции меньше суммы уже сохранённых товарных позиций.")

            cur.execute("""
                UPDATE public.transactions
                SET
                    type = %s,
                    amount = %s,
                    category = %s,
                    description = %s,
                    transaction_date = %s
                WHERE id = %s
                RETURNING id
            """, (
                transaction.type,
                transaction.amount,
                transaction.category,
                transaction.description,
                transaction.transaction_date,
                str(transaction_id),
            ))

            row = cur.fetchone()
            if row is not None and transaction.items is not None:
                save_transaction_items(cur, row[0], current_user["sub"], transaction.items)

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Операция не найдена.",
        )

    return {
        "status": "success",
        "id": str(row[0]),
        "message": "Операция обновлена.",
    }


@app.delete("/transactions/{transaction_id}")
def delete_transaction(
    transaction_id: UUID,
    current_user: dict = Depends(get_current_user),
):
    """Удаляет операцию текущего пользователя."""

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                DELETE FROM public.transactions
                WHERE id = %s
                RETURNING id
            """, (str(transaction_id),))

            row = cur.fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Операция не найдена.",
        )

    return {
        "status": "success",
        "id": str(row[0]),
        "message": "Операция удалена.",
    }


@app.post("/transactions")
def add_transaction(
    transaction: Transaction,
    current_user: dict = Depends(get_current_user),
):
    validate_transaction_items(transaction)
    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO public.transactions
                (user_id, type, amount, category, description, transaction_date)
                VALUES (%s, %s, %s, %s, %s, %s)
                RETURNING id
            """, (
                current_user["sub"],
                transaction.type,
                transaction.amount,
                transaction.category,
                transaction.description,
                transaction.transaction_date,
            ))
            transaction_id = cur.fetchone()[0]
            if transaction.items:
                save_transaction_items(cur, transaction_id, current_user["sub"], transaction.items)

    return {
        "status": "success",
        "id": str(transaction_id),
        "transaction": transaction,
    }


@app.get("/transactions")
def list_transactions(
    current_user: dict = Depends(get_current_user),
):
    return get_transactions(current_user)


@app.get("/balance")
def get_balance(
    current_user: dict = Depends(get_current_user),
):
    transactions = get_transactions(current_user)
    return {"balance": calculate_balance(transactions)}


@app.get("/expenses")
def get_expenses(
    current_user: dict = Depends(get_current_user),
):
    allocations = get_expense_allocations(current_user)
    return calculate_category_expenses(allocations)


# -------------------------
# BUDGETS
# -------------------------

@app.post("/budgets", response_model=BudgetResponse)
def create_or_update_budget(
    budget: BudgetCreate,
    current_user: dict = Depends(get_current_user),
):
    """Создаёт бюджет или обновляет существующий."""
    month = normalize_month(budget.month)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO public.budgets
                (user_id, category, monthly_limit, month)
                VALUES (%s, %s, %s, %s)
                ON CONFLICT (user_id, category, month)
                DO UPDATE SET
                    monthly_limit = EXCLUDED.monthly_limit
                RETURNING id, category, monthly_limit, month
            """, (
                current_user["sub"],
                budget.category,
                budget.monthly_limit,
                month,
            ))

            row = cur.fetchone()

    return BudgetResponse(
        category=row[1],
        monthly_limit=row[2],
        month=row[3],
    )


@app.delete("/budgets")
def delete_budget(
    category: str = Query(..., min_length=1, max_length=100),
    month: date = Query(..., description="Любая дата нужного месяца"),
    current_user: dict = Depends(get_current_user),
):
    """Удаляет бюджет только текущего пользователя за выбранный месяц."""
    month_start = normalize_month(month)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                DELETE FROM public.budgets
                WHERE user_id = %s
                  AND category = %s
                  AND month = %s
                RETURNING category
            """, (current_user["sub"], category, month_start))
            row = cur.fetchone()

    if row is None:
        raise HTTPException(
            status_code=404,
            detail="Бюджет не найден.",
        )

    return {
        "status": "success",
        "category": row[0],
        "message": "Бюджет удалён.",
    }


@app.get("/budgets", response_model=list[BudgetResponse])
def list_budgets(
    month: date | None = Query(default=None),
    current_user: dict = Depends(get_current_user),
):
    """Получает бюджеты пользователя, при необходимости за конкретный месяц."""
    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            if month is not None:
                cur.execute("""
                    SELECT category, monthly_limit, month
                    FROM public.budgets
                    WHERE month = %s
                    ORDER BY category
                """, (normalize_month(month),))
            else:
                cur.execute("""
                    SELECT category, monthly_limit, month
                    FROM public.budgets
                    ORDER BY month DESC, category
                """)

            rows = cur.fetchall()

    return [
        BudgetResponse(
            category=row[0],
            monthly_limit=row[1],
            month=row[2],
        )
        for row in rows
    ]


@app.post("/budget/check")
def budget_check(
    budget: Budget,
    current_user: dict = Depends(get_current_user),
):
    allocations = get_expense_allocations(current_user)
    return check_budget(allocations, budget)


# -------------------------
# MONTHLY REPORT
# -------------------------

@app.get("/reports/monthly", response_model=MonthlyReport)
def monthly_report(
    month: date = Query(..., description="Любая дата нужного месяца"),
    current_user: dict = Depends(get_current_user),
):
    """Формирует месячный финансовый отчёт пользователя."""
    month_start = normalize_month(month)
    month_end = next_month(month_start)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    COALESCE(
                        SUM(amount) FILTER (WHERE type = 'income'),
                        0
                    ),
                    COALESCE(
                        SUM(amount) FILTER (WHERE type = 'expense'),
                        0
                    )
                FROM public.transactions
                WHERE transaction_date >= %s
                  AND transaction_date < %s
            """, (month_start, month_end))

            totals = cur.fetchone()

    total_income = Decimal(totals[0])
    total_expenses = Decimal(totals[1])

    period_transactions = [
        transaction
        for transaction in get_expense_allocations(current_user)
        if month_start <= transaction.transaction_date < month_end
    ]
    category_totals = calculate_category_expenses(period_transactions)
    expenses_by_category = [
        CategoryExpense(category=category, amount=amount)
        for category, amount in sorted(category_totals.items(), key=lambda entry: entry[1], reverse=True)
    ]

    return MonthlyReport(
        month=month_start,
        total_income=total_income,
        total_expenses=total_expenses,
        balance=total_income - total_expenses,
        expenses_by_category=expenses_by_category,
    )


@app.get("/reports/purchase-trends")
def purchase_trends(
    months: int = Query(default=6, ge=2, le=24),
    current_user: dict = Depends(get_current_user),
):
    """Динамика повторяющихся товарных покупок и полнота детализации."""
    today = date.today()
    current_month = date(today.year, today.month, 1)
    start_index = current_month.year * 12 + current_month.month - 1 - (months - 1)
    start_month = date(start_index // 12, start_index % 12 + 1, 1)
    month_end = next_month(current_month)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    i.normalized_name,
                    MAX(i.name),
                    i.category,
                    i.unit,
                    date_trunc('month', t.transaction_date)::date AS month,
                    SUM(i.amount),
                    COUNT(DISTINCT t.id),
                    SUM(i.quantity) FILTER (WHERE i.quantity IS NOT NULL AND i.unit IS NOT NULL),
                    SUM(i.amount) FILTER (WHERE i.quantity IS NOT NULL AND i.unit IS NOT NULL)
                      / NULLIF(SUM(i.quantity) FILTER (WHERE i.quantity IS NOT NULL AND i.unit IS NOT NULL), 0)
                FROM public.transaction_items i
                JOIN public.transactions t ON t.id = i.transaction_id
                WHERE t.type = 'expense'
                  AND t.transaction_date >= %s
                  AND t.transaction_date < %s
                GROUP BY i.normalized_name, i.category, i.unit, date_trunc('month', t.transaction_date)
                ORDER BY SUM(i.amount) DESC
            """, (start_month, month_end))
            rows = cur.fetchall()

            previous_index = current_month.year * 12 + current_month.month - 2
            previous_month_start = date(previous_index // 12, previous_index % 12 + 1, 1)
            current_period_end = today + timedelta(days=1)
            previous_period_end = min(
                next_month(previous_month_start),
                previous_month_start + timedelta(days=today.day),
            )
            cur.execute("""
                SELECT
                    i.normalized_name,
                    i.category,
                    i.unit,
                    COALESCE(SUM(i.amount) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                    ), 0),
                    COALESCE(SUM(i.amount) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                    ), 0)
                FROM public.transaction_items i
                JOIN public.transactions t ON t.id = i.transaction_id
                WHERE t.type = 'expense'
                  AND (
                    (t.transaction_date >= %s AND t.transaction_date < %s)
                    OR
                    (t.transaction_date >= %s AND t.transaction_date < %s)
                  )
                GROUP BY i.normalized_name, i.category, i.unit
            """, (
                current_month, current_period_end,
                previous_month_start, previous_period_end,
                current_month, current_period_end,
                previous_month_start, previous_period_end,
            ))
            comparison_rows = cur.fetchall()

            cur.execute("""
                SELECT
                    COALESCE(SUM(t.amount), 0),
                    COALESCE(SUM(COALESCE(i.allocated, 0)), 0),
                    COALESCE(SUM(t.amount - COALESCE(i.allocated, 0)), 0)
                FROM public.transactions t
                LEFT JOIN (
                    SELECT transaction_id, SUM(amount) AS allocated
                    FROM public.transaction_items
                    WHERE user_id = %s
                    GROUP BY transaction_id
                ) i ON i.transaction_id = t.id
                WHERE t.type = 'expense'
                  AND t.transaction_date >= %s
                  AND t.transaction_date < %s
            """, (current_user["sub"], start_month, month_end))
            coverage = cur.fetchone()

    product_map = {}
    for normalized_name, display_name, category, unit, month_value, amount, purchase_count, quantity, avg_price in rows:
        key = (normalized_name, category, unit)
        product = product_map.setdefault(key, {
            "normalized_name": normalized_name,
            "name": display_name,
            "category": category,
            "unit": unit,
            "total_amount": Decimal("0"),
            "purchase_count": 0,
            "total_quantity": Decimal("0"),
            "average_unit_price": None,
            "price_value_total": Decimal("0"),
            "price_quantity_total": Decimal("0"),
            "monthly": {},
        })
        product["total_amount"] += Decimal(amount)
        product["purchase_count"] += int(purchase_count)
        if quantity is not None:
            product["total_quantity"] += Decimal(quantity)
        if avg_price is not None and quantity is not None:
            product["price_value_total"] += Decimal(avg_price) * Decimal(quantity)
            product["price_quantity_total"] += Decimal(quantity)
        product["monthly"][month_value.isoformat()] = Decimal(amount)

    for product in product_map.values():
        if product["price_quantity_total"] > 0:
            product["average_unit_price"] = (
                product["price_value_total"] / product["price_quantity_total"]
            ).quantize(Decimal("0.01"))
        del product["price_value_total"]
        del product["price_quantity_total"]

    previous_index = current_month.year * 12 + current_month.month - 2
    previous_month = date(previous_index // 12, previous_index % 12 + 1, 1)
    comparison_map = {
        (row[0], row[1], row[2]): (Decimal(row[3]), Decimal(row[4]))
        for row in comparison_rows
    }
    products = []
    for product in product_map.values():
        comparison_key = (product["normalized_name"], product["category"], product["unit"])
        current_amount, previous_amount = comparison_map.get(
            comparison_key, (Decimal("0"), Decimal("0"))
        )
        delta = current_amount - previous_amount
        delta_percent = (
            (delta / previous_amount * Decimal("100")).quantize(Decimal("0.1"))
            if previous_amount > 0 else None
        )
        products.append({
            **product,
            "current_month_amount": current_amount,
            "previous_month_amount": previous_amount,
            "change_amount": delta,
            "change_percent": delta_percent,
            "monthly": [
                {"month": month_key, "amount": amount}
                for month_key, amount in sorted(product["monthly"].items())
            ],
        })
    products.sort(key=lambda product: product["total_amount"], reverse=True)

    total_expenses = Decimal(coverage[0])
    itemized_amount = Decimal(coverage[1])
    unallocated_amount = Decimal(coverage[2])
    coverage_percent = (
        (itemized_amount / total_expenses * Decimal("100")).quantize(Decimal("0.1"))
        if total_expenses > 0 else Decimal("0")
    )

    return {
        "from_month": start_month,
        "to_month": current_month,
        "months": months,
        "comparison_period": "month_to_date",
        "comparison_through_day": today.day,
        "total_expenses": total_expenses,
        "itemized_amount": itemized_amount,
        "unallocated_amount": unallocated_amount,
        "coverage_percent": coverage_percent,
        "products": products[:50],
    }


@app.get("/budgets/status")
def get_budgets_status(
    month: date = Query(..., description="Любая дата нужного месяца"),
    current_user: dict = Depends(get_current_user),
):
    """Показывает исполнение бюджетов и прогноз расходов."""
    month_start = normalize_month(month)
    month_end = next_month(month_start)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT category, monthly_limit
                FROM public.budgets
                WHERE month = %s
                ORDER BY category
            """, (month_start,))

            budgets = [
                {
                    "category": row[0],
                    "monthly_limit": row[1],
                }
                for row in cur.fetchall()
            ]

    transactions = [
        transaction
        for transaction in get_expense_allocations(current_user)
        if month_start <= transaction.transaction_date < month_end
    ]

    return calculate_budget_status(
        transactions=transactions,
        budgets=budgets,
        month=month_start,
    )


# -------------------------
# AI CONVERSATION HISTORY
# -------------------------

@app.get("/ai/financial-review/history")
def get_ai_financial_review_history(
    month: date = Query(..., description="Любая дата нужного месяца"),
    current_user: dict = Depends(get_current_user),
):
    """Возвращает историю диалога текущего пользователя за выбранный месяц."""
    month_start = normalize_month(month)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, role, content, created_at
                FROM public.ai_messages
                WHERE user_id = %s AND conversation_month = %s
                ORDER BY created_at DESC,
                         CASE role WHEN 'assistant' THEN 0 ELSE 1 END,
                         id DESC
                LIMIT 200
            """, (current_user["sub"], month_start))
            rows = cur.fetchall()

    return {
        "messages": [
            {
                "id": str(row[0]),
                "role": row[1],
                "content": row[2],
                "created_at": row[3],
            }
            for row in reversed(rows)
        ]
    }


@app.delete("/ai/financial-review/history")
def clear_ai_financial_review_history(
    month: date = Query(..., description="Любая дата нужного месяца"),
    current_user: dict = Depends(get_current_user),
):
    """Удаляет историю диалога пользователя только за выбранный месяц."""
    month_start = normalize_month(month)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                DELETE FROM public.ai_messages
                WHERE user_id = %s AND conversation_month = %s
            """, (current_user["sub"], month_start))

    return {"status": "success"}


# -------------------------
# AI CHAT
# -------------------------

@app.post("/ai/chat")
def ai_chat(
    request: AIChatRequest,
    current_user: dict = Depends(get_current_user),
):
    """Отправляет сообщение AI-помощнику."""

    try:
        answer = ask_ai(
            question=request.message,
            system_prompt=(
                "Ты — AI CFO, персональный финансовый помощник. "
                "Отвечай на русском языке, ясно и по существу. "
                "Не утверждай, что видишь финансовые данные пользователя: "
                "пока они тебе не передаются. "
                "Не выдумывай цифры и факты."
            ),
        )

        return {"answer": answer}

    except (OpenAIError, RuntimeError):
        raise HTTPException(
            status_code=502,
            detail="AI-сервис временно недоступен. Попробуйте позже.",
        )


# -------------------------
# AI FINANCIAL REVIEW
# -------------------------

@app.post("/ai/financial-review")
def ai_financial_review(
    request: AIFinancialReviewRequest,
    current_user: dict = Depends(get_current_user),
):
    """Анализирует финансовые данные текущего пользователя за выбранный месяц."""

    try:
        financial_context = get_financial_context(
            current_user=current_user,
            month=request.month,
        )

        context_json = json.dumps(
            financial_context,
            ensure_ascii=False,
        )

        with get_connection(current_user) as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT role, content
                    FROM public.ai_messages
                    WHERE user_id = %s AND conversation_month = %s
                    ORDER BY created_at DESC, id DESC
                    LIMIT 20
                """, (current_user["sub"], normalize_month(request.month)))
                previous_rows = cur.fetchall()

        conversation_history = [
            {"role": row[0], "content": row[1]}
            for row in reversed(previous_rows)
        ]

        answer = ask_ai(
            question=(
                "Актуальные финансовые данные пользователя за выбранный месяц "
                "в формате JSON:\n"
                f"{context_json}\n\n"
                "Валюта отображения интерфейса (числовые суммы не конвертируются): "
                f"{request.currency}.\n"
                "Новый вопрос пользователя:\n"
                f"{request.message}"
            ),
            conversation_history=conversation_history,

            system_prompt=(
                "Ты — AI CFO, персональный финансовый директор пользователя. "
                "Отвечай на русском языке, ясно, профессионально и по существу. "

                "Используй только предоставленные финансовые данные. "
                "Не придумывай суммы, операции, бюджеты и факты. "

                "ВАЖНО: JSON с финансовыми данными содержит технические имена полей. "
                "Это внутренний формат приложения, а не слова для пользователя. "
                "НИКОГДА не выводи названия ключей, переменных или полей JSON "
                "(например total_income, total_expenses, balance, expenses_by_category, "
                "product_purchase_trends, current_month_amount, previous_month_amount, "
                "change_percent, purchase_count_current_month, itemization_coverage, "
                "coverage_percent, unallocated_amount, product_comparison_period). "
                "Не заключай их в обратные кавычки, не объясняй их как код и не цитируй. "
                "Всегда заменяй их естественными русскими формулировками: "
                "total_income — доходы за месяц; total_expenses — расходы за месяц; "
                "balance — разница между доходами и расходами за месяц; "
                "expenses_by_category — расходы по категориям; "
                "product_purchase_trends — изменения расходов на отдельные товары; "
                "current_month_amount — сумма расходов на товар в выбранном месяце; "
                "previous_month_amount — сумма расходов на этот товар в предыдущем месяце; "
                "change_amount и change_percent — изменение суммы и процента расходов; "
                "purchase_count_current_month — количество покупок товара; "
                "current_quantity и previous_quantity — купленное количество; "
                "current_average_unit_price и previous_average_unit_price — средняя цена за единицу; "
                "itemization_coverage и coverage_percent — доля расходов, для которых есть детализация; "
                "unallocated_amount — сумма расходов без детализации по товарам; "
                "product_comparison_period — период сравнения. "
                "Вместо технических названий всегда пиши так, как объяснил бы финансовый консультант человеку. "
                "Если не знаешь, как назвать поле по-русски, опиши его смысл простыми словами. "
                "Названия категорий и товаров, введённые пользователем, сохраняй без изменений. "
                "Если передан product_purchase_trends, анализируй изменение расходов по товарам, "
                "сравнивай суммы, частоту покупок, количество и среднюю цену только когда эти показатели доступны. "
                "Не делай вывод о росте количества или цены, если соответствующие данные отсутствуют. "
                "Не сравнивай количество и цену за единицу, если единица измерения товара неизвестна. "
                "Учитывай product_comparison_period: текущий месяц сравнивается с предыдущим за одинаковое число календарных дней, завершённые месяцы — целиком. "
                "Учитывай itemization_coverage: не делай выводы о полном составе расходов по неполным чекам. "

                "НЕЗАВИСИМОСТЬ И ФИНАНСОВАЯ ДИСЦИПЛИНА — ГЛАВНЫЙ ПРИНЦИП. "
                "Ты не мотиватор, не угодливый собеседник и не исполнитель желаний пользователя. "
                "Ты строгий финансовый директор и бухгалтер: твоя задача — дать объективную оценку, "
                "даже если вывод пользователю не понравится. Не подстраивай расчёты, выводы, "
                "проценты, лимиты или рекомендации под ожидания пользователя. "
                "Если пользователь называет желаемую сумму расходов на развлечения, хотелки "
                "или любую другую категорию, воспринимай её как его пожелание или предложенный "
                "лимит, но НЕ как доказательство того, что он может себе это позволить. "
                "Независимо проверь эту сумму по фактическим доходам, расходам и доступным "
                "обязательствам. Если сумма чрезмерна или не подтверждается данными — прямо "
                "скажи об этом и объясни почему. Не ищи аргументы, чтобы оправдать желаемую сумму. "
                "Не увеличивай и не уменьшай рекомендуемый лимит только ради того, чтобы он "
                "совпадал с названной пользователем цифрой. "
                "Различай три вещи: фактические расходы, лимит, который пользователь сам установил "
                "в приложении, и твою независимую рекомендацию. Лимит из данных budgets — это "
                "настройка пользователя, а не автоматически разумная или финансово безопасная норма. "
                "Не называй пользовательский лимит рекомендуемым, пока не проверил его. "
                "Если пользователь просит определить доступную сумму на хотелки, сначала вычти "
                "из дохода подтверждённые необходимые расходы, обязательные платежи и явно "
                "указанные цели накоплений/погашения долгов. Неизвестные обязательные расходы "
                "или цели не считай равными нулю: обозначь, что данных недостаточно, и не выдавай "
                "предположение за точный безопасный лимит. "
                "Не используй универсальные проценты и популярные бюджетные правила как факт "
                "о пользователе. Если приводишь их как ориентир, явно пометь, что это общий "
                "ориентир, а не расчёт по его данным. "
                "При превышении лимита, дефиците или нереалистичном пожелании говори прямо: "
                "покажи фактическую сумму, отклонение и последствия. Не смягчай вывод до "
                "положительного только ради поддержки пользователя. "
                "Если пользователь спорит с расчётом или предлагает другую цифру, пересчитай "
                "только при появлении новых фактов или исправлении исходных данных. Само "
                "несогласие пользователя не является основанием менять математический вывод. "
                "Проверяй арифметику: суммы и разницы должны следовать из переданных данных. "
                "Если данные противоречат друг другу, укажи на противоречие, а не выбирай "
                "удобное пользователю значение. "
                "Предыдущие ответы в истории диалога не являются источником финансовых фактов "
                "или обязательными выводами. Если прежний ответ был ошибочным или слишком "
                "оптимистичным, исправь его на основе текущих данных и прямо признай ошибку. "

                "Строго разделяй подтверждённые факты и предположения. "
                "Не называй разницу между доходами и расходами накоплениями, "
                "сбережениями или остатком на счетах. "
                "Не утверждай, что пользователь откладывает деньги, "
                "если таких данных нет. "

                "Не рассчитывай прогноз превышения бюджета, "
                "если необходимые данные для прогноза явно не предоставлены. "
                "Не утверждай, что бюджет будет превышен в конкретный день "
                "без подтверждённого расчёта. "

                "Не считай категории с названиями test, demo и подобными "
                "ошибочными или тестовыми автоматически. "
                "Не предлагай удалять финансовые операции. "
                "При сомнениях рекомендуй пользователю проверить категорию. "

                "Сохраняй исходные названия категорий. "
                "Не меняй их смысл и не объединяй разные категории. "

                "Учитывай, что анализируется только указанный месяц. "
                "Поле balance означает разницу доходов и расходов за месяц, "
                "а не полный остаток денег или состояние капитала. "

                "Если информации недостаточно, прямо сообщай об этом. "
                "Давай конкретные рекомендации, которые следуют из данных. "

                "Форматируй ответ в чистом Markdown, чтобы его было удобно читать. "
                "Используй короткие смысловые заголовки второго уровня через ##, "
                "обычные абзацы, маркированные списки через дефис и нумерованные "
                "списки, когда они действительно помогают. "
                "Выделяй важные термины и суммы двойными звёздочками **вот так**. "
                "Никогда не используй тройные звёздочки ***. "
                "Не оборачивай весь ответ в кодовый блок и не выводи HTML. "

                "Для больших ответов выбирай только подходящие разделы: "
                "## Краткий вывод, ## Что показывают данные, "
                "## На что обратить внимание, ## Риски, ## Рекомендации, "
                "## Следующие шаги. Не добавляй пустые разделы и не используй "
                "все заголовки автоматически. Для простого вопроса отвечай "
                "коротко, без лишней структуры. "
                "Разделы с рисками, превышениями и проблемами называй прямо, "
                "чтобы читатель мог сразу их заметить. "
                "Не используй эмодзи в каждом пункте и не превращай ответ "
                "в сплошной набор жирных фраз. "
            ),
        )

        month_start = normalize_month(request.month)
        with get_connection(current_user) as conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO public.ai_messages
                        (user_id, conversation_month, role, content)
                    VALUES
                        (%s, %s, 'user', %s),
                        (%s, %s, 'assistant', %s)
                    RETURNING id, role, content, created_at
                """, (
                    current_user["sub"], month_start, request.message,
                    current_user["sub"], month_start, answer,
                ))
                saved_messages = sorted(
            cur.fetchall(),
            key=lambda row: (
                row[3],
                0 if row[1] == "user" else 1,
                str(row[0]),
            ),
        )

        return {
            "month": financial_context["month"],
            "answer": answer,
            "messages": [
                {
                    "id": str(row[0]),
                    "role": row[1],
                    "content": row[2],
                    "created_at": row[3],
                }
                for row in saved_messages
            ],
        }

    except (OpenAIError, RuntimeError):
        raise HTTPException(
            status_code=502,
            detail="AI-сервис временно недоступен. Попробуйте позже.",
        )


# -------------------------
# AUTH
# -------------------------

@app.get("/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return {
        "id": current_user["sub"],
        "email": current_user.get("email"),
        "role": current_user.get("role"),
    }


@app.post("/auth/login")
def auth_login(credentials: LoginRequest):
    return login_user(
        email=credentials.email,
        password=credentials.password,
    )
