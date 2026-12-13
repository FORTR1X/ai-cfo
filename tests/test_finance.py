
from datetime import date
from decimal import Decimal

from app.models import Transaction, Budget
from app.finance import (
    calculate_balance,
    calculate_category_expenses,
    check_budget,
    calculate_budget_status,
)


def make_transaction(
    transaction_type: str,
    amount: str,
    category: str,
    transaction_date: date,
) -> Transaction:
    return Transaction(
        type=transaction_type,
        amount=Decimal(amount),
        category=category,
        description="Test transaction",
        transaction_date=transaction_date,
    )


def test_calculate_balance():
    transactions = [
        make_transaction("income", "3000", "salary", date(2026, 12, 1)),
        make_transaction("expense", "500", "food", date(2026, 12, 2)),
    ]

    assert calculate_balance(transactions) == Decimal("2500")


def test_calculate_category_expenses():
    transactions = [
        make_transaction("expense", "300", "food", date(2026, 12, 1)),
        make_transaction("expense", "200", "food", date(2026, 12, 2)),
        make_transaction("expense", "100", "transport", date(2026, 12, 3)),
    ]

    result = calculate_category_expenses(transactions)

    assert result["food"] == Decimal("500")
    assert result["transport"] == Decimal("100")


def test_check_budget():
    transactions = [
        make_transaction("expense", "300", "food", date(2026, 12, 1)),
    ]

    budget = Budget(
        category="food",
        monthly_limit=Decimal("500"),
    )

    result = check_budget(transactions, budget)

    assert result["spent"] == Decimal("300")
    assert result["remaining"] == Decimal("200")
    assert result["exceeded"] is False

def test_budget_status_normal():
    transactions = [
        make_transaction("expense", "100", "food", date(2026, 12, 5)),
    ]

    budgets = [
        {"category": "food", "monthly_limit": Decimal("600")}
    ]

    result = calculate_budget_status(
        transactions,
        budgets,
        date(2026, 12, 1),
        today=date(2026, 12, 10),
    )

    assert result[0]["status"] == "normal"
    assert result[0]["spent"] == Decimal("100")
    assert result[0]["exceeded"] is False



def test_budget_status_warning():
    transactions = [
        make_transaction("expense", "500", "food", date(2026, 12, 5)),
    ]

    budgets = [
        {"category": "food", "monthly_limit": Decimal("600")}
    ]

    result = calculate_budget_status(
        transactions,
        budgets,
        date(2026, 12, 1),
        today=date(2026, 12, 10),
    )

    assert result[0]["status"] == "warning"
    assert result[0]["usage_percent"] == Decimal("83.3")
    assert result[0]["forecast_exceeded"] is True


def test_budget_status_exceeded():
    transactions = [
        make_transaction("expense", "700", "food", date(2026, 12, 5)),
    ]

    budgets = [
        {"category": "food", "monthly_limit": Decimal("600")}
    ]

    result = calculate_budget_status(
        transactions,
        budgets,
        date(2026, 12, 1),
        today=date(2026, 12, 10),
    )

    assert result[0]["status"] == "exceeded"
    assert result[0]["exceeded"] is True
    assert result[0]["remaining"] == Decimal("-100")


def test_budget_status_future_month():
    budgets = [
        {"category": "food", "monthly_limit": Decimal("600")}
    ]

    result = calculate_budget_status(
        [],
        budgets,
        date(2027, 1, 1),
        today=date(2026, 12, 10),
    )

    assert result[0]["status"] == "normal"
    assert result[0]["forecast"] is None
    assert result[0]["forecast_exceeded"] is False
    assert result[0]["days_remaining"] == 0
