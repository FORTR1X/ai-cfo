
from datetime import date
from decimal import Decimal

from app.database import get_connection


def get_financial_context(current_user: dict, month: date) -> dict:
    """
    Формирует финансовую сводку текущего пользователя.
    Доступ к данным ограничивается существующим RLS.
    """

    month_start = date(month.year, month.month, 1)

    if month.month == 12:
        month_end = date(month.year + 1, 1, 1)
    else:
        month_end = date(month.year, month.month + 1, 1)

    with get_connection(current_user) as conn:
        with conn.cursor() as cur:

            # Доходы и расходы за месяц
            cur.execute("""
                SELECT
                    COALESCE(
                        SUM(amount) FILTER (WHERE type = 'income'), 0
                    ),
                    COALESCE(
                        SUM(amount) FILTER (WHERE type = 'expense'), 0
                    )
                FROM public.transactions
                WHERE transaction_date >= %s
                  AND transaction_date < %s
            """, (month_start, month_end))

            totals = cur.fetchone()

            # Расходы по категориям
            cur.execute("""
                SELECT category, SUM(amount)
                FROM public.transactions
                WHERE type = 'expense'
                  AND transaction_date >= %s
                  AND transaction_date < %s
                GROUP BY category
                ORDER BY SUM(amount) DESC
            """, (month_start, month_end))

            categories = cur.fetchall()

            # Бюджеты за выбранный месяц
            cur.execute("""
                SELECT category, monthly_limit
                FROM public.budgets
                WHERE month = %s
                ORDER BY category
            """, (month_start,))

            budgets = cur.fetchall()

    total_income = Decimal(totals[0])
    total_expenses = Decimal(totals[1])

    category_data = {
        row[0]: Decimal(row[1])
        for row in categories
    }

    budget_data = []

    for category, monthly_limit in budgets:
        limit = Decimal(monthly_limit)
        spent = category_data.get(category, Decimal("0"))
        remaining = limit - spent

        budget_data.append({
            "category": category,
            "limit": str(limit),
            "spent": str(spent),
            "remaining": str(remaining),
            "exceeded": spent > limit,
        })

    return {
        "month": month_start.isoformat(),
        "total_income": str(total_income),
        "total_expenses": str(total_expenses),
        "balance": str(total_income - total_expenses),
        "expenses_by_category": [
            {
                "category": category,
                "amount": str(amount),
            }
            for category, amount in category_data.items()
        ],
        "budgets": budget_data,
    }
