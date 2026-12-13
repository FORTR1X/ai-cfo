
from fastapi import FastAPI

from app.models import Transaction, Budget
from app.finance import (
    calculate_balance,
    calculate_category_expenses,
    check_budget
)

app = FastAPI(title="AI CFO API")

# Временное хранилище для первого занятия.
# Позже заменим PostgreSQL.
transactions = []


@app.get("/")
def home():
    return {
        "message": "AI CFO is running"
    }


@app.post("/transactions")
def add_transaction(transaction: Transaction):
    transactions.append(transaction)

    return {
        "status": "success",
        "transaction": transaction
    }


@app.get("/balance")
def get_balance():
    return {
        "balance": calculate_balance(transactions)
    }


@app.get("/expenses")
def get_expenses():
    return calculate_category_expenses(transactions)


@app.post("/budget/check")
def budget_check(budget: Budget):
    return check_budget(transactions, budget)
