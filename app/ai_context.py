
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

            # Расходы по категориям с учётом товарных позиций и нераспределённого остатка.
            cur.execute("""
                WITH category_allocations AS (
                    SELECT i.category, i.amount
                    FROM public.transactions t
                    JOIN public.transaction_items i ON i.transaction_id = t.id
                    WHERE t.type = 'expense'
                      AND t.transaction_date >= %s
                      AND t.transaction_date < %s
                    UNION ALL
                    SELECT t.category, t.amount - COALESCE(items.allocated, 0)
                    FROM public.transactions t
                    LEFT JOIN (
                        SELECT transaction_id, SUM(amount) AS allocated
                        FROM public.transaction_items
                        WHERE user_id = %s
                        GROUP BY transaction_id
                    ) items ON items.transaction_id = t.id
                    WHERE t.type = 'expense'
                      AND t.transaction_date >= %s
                      AND t.transaction_date < %s
                      AND t.amount > COALESCE(items.allocated, 0)
                )
                SELECT category, SUM(amount)
                FROM category_allocations
                GROUP BY category
                ORDER BY SUM(amount) DESC
            """, (month_start, month_end, current_user["sub"], month_start, month_end))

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
