
from fastapi import FastAPI

from app.models import Transaction, Budget
from app.finance import (
    calculate_balance,
    calculate_category_expenses,
    check_budget
)
from app.database import get_connection
from app.auth import get_current_user, LoginRequest, login_user
from fastapi import Depends

app = FastAPI(title="AI CFO API")


def get_transactions():
    """Получает все транзакции из PostgreSQL."""

    with get_connection() as conn:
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
            transaction_date=row[4]
        )
        for row in rows
    ]


@app.get("/")
def home():
    return {
        "message": "AI CFO is running"
    }


@app.post("/transactions")
def add_transaction(transaction: Transaction):
    """Сохраняет транзакцию в PostgreSQL."""

    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO public.transactions
                (type, amount, category, description, transaction_date)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id
            """, (
                transaction.type,
                transaction.amount,
                transaction.category,
                transaction.description,
                transaction.transaction_date
            ))

            transaction_id = cur.fetchone()[0]

    return {
        "status": "success",
        "id": str(transaction_id),
        "transaction": transaction
    }


@app.get("/transactions")
def list_transactions():
    """Возвращает все транзакции из PostgreSQL."""

    return get_transactions()


@app.get("/balance")
def get_balance():
    transactions = get_transactions()

    return {
        "balance": calculate_balance(transactions)
    }


@app.get("/expenses")
def get_expenses():
    transactions = get_transactions()

    return calculate_category_expenses(transactions)


@app.post("/budget/check")
def budget_check(budget: Budget):
    transactions = get_transactions()

    return check_budget(transactions, budget)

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