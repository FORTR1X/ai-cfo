
from datetime import date
from decimal import Decimal

from app.models import Transaction, Budget
from app.finance import (
    calculate_balance,
    calculate_category_expenses,
    check_budget
)


def test_financial_calculations():

    transactions = [
        Transaction(
            amount=Decimal("3000"),
            type="income",
            category="salary",
            description="Salary",
            transaction_date=date(2026, 12, 1)
        ),
        Transaction(
            amount=Decimal("400"),
            type="expense",
            category="food",
            description="Groceries",
            transaction_date=date(2026, 12, 2)
        ),
        Transaction(
            amount=Decimal("100"),
            type="expense",
            category="food",
            description="Restaurant",
            transaction_date=date(2026, 12, 3)
        )
    ]

    assert calculate_balance(transactions) == Decimal("2500")

    expenses = calculate_category_expenses(transactions)

    assert expenses["food"] == Decimal("500")

    budget = Budget(
        category="food",
        monthly_limit=Decimal("600")
    )

    result = check_budget(transactions, budget)

    assert result["remaining"] == Decimal("100")
    assert result["exceeded"] is False
