
from decimal import Decimal

from app.models import Transaction, Budget


def calculate_balance(
    transactions: list[Transaction]
) -> Decimal:

    income = sum(
        (t.amount for t in transactions if t.type == "income"),
        Decimal("0")
    )

    expenses = sum(
        (t.amount for t in transactions if t.type == "expense"),
        Decimal("0")
    )

    return income - expenses


def calculate_category_expenses(
    transactions: list[Transaction]
) -> dict[str, Decimal]:

    result = {}

    for transaction in transactions:
        if transaction.type == "expense":
            category = transaction.category

            result[category] = (
                result.get(category, Decimal("0"))
                + transaction.amount
            )

    return result


def check_budget(
    transactions: list[Transaction],
    budget: Budget
) -> dict:

    expenses = calculate_category_expenses(
        transactions
    )

    spent = expenses.get(
        budget.category,
        Decimal("0")
    )

    remaining = budget.monthly_limit - spent

    return {
        "category": budget.category,
        "limit": budget.monthly_limit,
        "spent": spent,
        "remaining": remaining,
        "exceeded": remaining < 0
    }
