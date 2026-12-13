
from calendar import monthrange
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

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
    expenses = calculate_category_expenses(transactions)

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


def calculate_budget_status(
    transactions: list[Transaction],
    budgets: list[dict],
    month: date,
    today: date | None = None,
) -> list[dict]:
    """
    Рассчитывает исполнение месячных бюджетов,
    прогноз расходов и рекомендации.
    """

    today = today or date.today()

    month_start = date(month.year, month.month, 1)
    days_in_month = monthrange(month.year, month.month)[1]

    is_current_month = (
        today.year == month.year
        and today.month == month.month
    )

    is_future_month = month_start > date(
        today.year, today.month, 1
    )

    if is_current_month:
        elapsed_days = today.day
    elif is_future_month:
        elapsed_days = 0
    else:
        elapsed_days = days_in_month

    expenses_by_category = {}

    for transaction in transactions:
        if (
            transaction.type == "expense"
            and transaction.transaction_date.year == month.year
            and transaction.transaction_date.month == month.month
        ):
            category = transaction.category

            expenses_by_category[category] = (
                expenses_by_category.get(
                    category, Decimal("0")
                )
                + transaction.amount
            )

    result = []

    for budget in budgets:
        category = budget["category"]
        limit = Decimal(budget["monthly_limit"])

        spent = expenses_by_category.get(
            category,
            Decimal("0")
        )

        remaining = limit - spent

        usage_percent = (
            (spent / limit * Decimal("100"))
            .quantize(
                Decimal("0.1"),
                rounding=ROUND_HALF_UP
            )
            if limit > 0 else Decimal("0")
        )

        if is_current_month and elapsed_days > 0:
            forecast = (
                spent / Decimal(elapsed_days)
                * Decimal(days_in_month)
            ).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )
        elif not is_future_month:
            forecast = spent
        else:
            forecast = None

        exceeded = spent > limit

        forecast_exceeded = (
            forecast is not None and forecast > limit
        )

        if exceeded:
            status = "exceeded"
        elif (
            usage_percent >= Decimal("80")
            or forecast_exceeded
        ):
            status = "warning"
        else:
            status = "normal"

        days_remaining = (
            days_in_month - elapsed_days
            if is_current_month else 0
        )

        daily_limit = (
            (remaining / Decimal(days_remaining)).quantize(
                Decimal("0.01"),
                rounding=ROUND_HALF_UP
            )
            if (
                is_current_month
                and days_remaining > 0
                and remaining > 0
            )
            else Decimal("0.00")
        )

        forecast_overrun = (
            max(forecast - limit, Decimal("0"))
            if forecast is not None
            else None
        )

        if is_future_month:
            recommendation = (
                "Будущие расходы пока не прогнозируются."
            )
        elif remaining <= 0:
            recommendation = (
                "Месячный бюджет исчерпан. "
                "Рекомендуется временно остановить расходы этой категории."
            )
        elif is_current_month:
            recommendation = (
                f"Рекомендуется тратить не более "
                f"{daily_limit} в день."
            )
        else:
            recommendation = (
                "Месячный период завершён. "
                "Сравните фактические расходы с бюджетом."
            )

        result.append({
            "category": category,
            "limit": limit,
            "spent": spent,
            "remaining": remaining,
            "usage_percent": usage_percent,
            "exceeded": exceeded,
            "forecast": forecast,
            "forecast_exceeded": forecast_exceeded,
            "status": status,
            "days_remaining": days_remaining,
            "daily_limit": daily_limit,
            "forecast_overrun": forecast_overrun,
            "recommendation": recommendation,
        })

    return result
