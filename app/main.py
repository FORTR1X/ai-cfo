
from datetime import date
from decimal import Decimal

from fastapi import Depends, FastAPI, Query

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
)
from app.database import get_connection
from app.auth import get_current_user, LoginRequest, login_user


app = FastAPI(title="AI CFO API")


def get_transactions(current_user: dict):
    """Получает транзакции только текущего пользователя."""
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


def normalize_month(value: date) -> date:
    """Приводит дату к первому дню месяца."""
    return date(value.year, value.month, 1)


def next_month(value: date) -> date:
    """Возвращает первый день следующего месяца."""
    if value.month == 12:
        return date(value.year + 1, 1, 1)

    return date(value.year, value.month + 1, 1)


@app.get("/")
def home():
    return {"message": "AI CFO is running"}


# -------------------------
# TRANSACTIONS
# -------------------------

@app.post("/transactions")
def add_transaction(
    transaction: Transaction,
    current_user: dict = Depends(get_current_user),
):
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
    transactions = get_transactions(current_user)
    return calculate_category_expenses(transactions)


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
    transactions = get_transactions(current_user)
    return check_budget(transactions, budget)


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

            cur.execute("""
                SELECT category, SUM(amount)
                FROM public.transactions
                WHERE type = 'expense'
                  AND transaction_date >= %s
                  AND transaction_date < %s
                GROUP BY category
                ORDER BY SUM(amount) DESC
            """, (month_start, month_end))

            category_rows = cur.fetchall()

    total_income = Decimal(totals[0])
    total_expenses = Decimal(totals[1])

    expenses_by_category = [
        CategoryExpense(
            category=row[0],
            amount=Decimal(row[1]),
        )
        for row in category_rows
    ]

    return MonthlyReport(
        month=month_start,
        total_income=total_income,
        total_expenses=total_expenses,
        balance=total_income - total_expenses,
        expenses_by_category=expenses_by_category,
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
