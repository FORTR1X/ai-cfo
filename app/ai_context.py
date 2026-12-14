
from datetime import date, timedelta
from decimal import Decimal

from app.database import get_connection


def get_financial_context(current_user: dict, month: date) -> dict:
    """
    Формирует финансовую сводку текущего пользователя.
    Доступ к данным ограничивается существующим RLS.
    """

    month_start = date(month.year, month.month, 1)
    previous_index = month_start.year * 12 + month_start.month - 2
    previous_month_start = date(previous_index // 12, previous_index % 12 + 1, 1)

    if month.month == 12:
        month_end = date(month.year + 1, 1, 1)
    else:
        month_end = date(month.year, month.month + 1, 1)

    today = date.today()
    is_current_month = month_start.year == today.year and month_start.month == today.month
    current_comparison_end = min(month_end, today + timedelta(days=1)) if is_current_month else month_end
    previous_comparison_end = (
        min(month_start, previous_month_start + timedelta(days=today.day))
        if is_current_month else month_start
    )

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

            # Повторяющиеся товары: сравнение выбранного месяца с предыдущим.
            cur.execute("""
                SELECT
                    i.normalized_name,
                    MAX(i.name),
                    i.category,
                    i.unit,
                    COALESCE(SUM(i.amount) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                    ), 0),
                    COALESCE(SUM(i.amount) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                    ), 0),
                    COUNT(DISTINCT t.id) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                    ),
                    SUM(i.quantity) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                          AND i.quantity IS NOT NULL AND i.unit IS NOT NULL
                    ),
                    SUM(i.quantity) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                          AND i.quantity IS NOT NULL AND i.unit IS NOT NULL
                    ),
                    SUM(i.amount) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                          AND i.quantity IS NOT NULL AND i.unit IS NOT NULL
                    ) / NULLIF(SUM(i.quantity) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                          AND i.quantity IS NOT NULL AND i.unit IS NOT NULL
                    ), 0),
                    SUM(i.amount) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                          AND i.quantity IS NOT NULL AND i.unit IS NOT NULL
                    ) / NULLIF(SUM(i.quantity) FILTER (
                        WHERE t.transaction_date >= %s AND t.transaction_date < %s
                          AND i.quantity IS NOT NULL AND i.unit IS NOT NULL
                    ), 0)
                FROM public.transaction_items i
                JOIN public.transactions t ON t.id = i.transaction_id
                WHERE t.type = 'expense'
                  AND t.transaction_date >= %s
                  AND t.transaction_date < %s
                GROUP BY i.normalized_name, i.category, i.unit
                ORDER BY SUM(i.amount) DESC
                LIMIT 30
            """, (
                month_start, current_comparison_end,
                previous_month_start, previous_comparison_end,
                month_start, current_comparison_end,
                month_start, current_comparison_end,
                previous_month_start, previous_comparison_end,
                month_start, current_comparison_end,
                month_start, current_comparison_end,
                previous_month_start, previous_comparison_end,
                previous_month_start, previous_comparison_end,
                previous_month_start, current_comparison_end,
            ))
            product_rows = cur.fetchall()

            cur.execute("""
                SELECT
                    COALESCE(SUM(t.amount), 0),
                    COALESCE(SUM(COALESCE(i.allocated, 0)), 0)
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
            """, (current_user["sub"], month_start, month_end))
            itemization_totals = cur.fetchone()

    total_income = Decimal(totals[0])
    total_expenses = Decimal(totals[1])

    category_data = {
        row[0]: Decimal(row[1])
        for row in categories
    }

    product_trends = []
    for (normalized_name, display_name, category, unit, current_amount, previous_amount, purchase_count,
         current_quantity, previous_quantity, current_unit_price, previous_unit_price) in product_rows:
        current_amount = Decimal(current_amount)
        previous_amount = Decimal(previous_amount)
        delta = current_amount - previous_amount
        product_trends.append({
            "name": display_name,
            "normalized_name": normalized_name,
            "category": category,
            "unit": unit,
            "current_month_amount": str(current_amount),
            "previous_month_amount": str(previous_amount),
            "change_amount": str(delta),
            "change_percent": (
                str((delta / previous_amount * Decimal("100")).quantize(Decimal("0.1")))
                if previous_amount > 0 else None
            ),
            "purchase_count_current_month": int(purchase_count or 0),
            "current_quantity": str(current_quantity) if current_quantity is not None else None,
            "previous_quantity": str(previous_quantity) if previous_quantity is not None else None,
            "current_average_unit_price": str(current_unit_price) if current_unit_price is not None else None,
            "previous_average_unit_price": str(previous_unit_price) if previous_unit_price is not None else None,
        })

    total_expenses_with_items = Decimal(itemization_totals[0])
    itemized_expenses = Decimal(itemization_totals[1])
    itemization_coverage_percent = (
        (itemized_expenses / total_expenses_with_items * Decimal("100")).quantize(Decimal("0.1"))
        if total_expenses_with_items > 0 else Decimal("0")
    )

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
        "product_purchase_trends": product_trends,
        "product_comparison_period": {
            "type": "month_to_date" if is_current_month else "full_month",
            "through_day": today.day if is_current_month else None,
        },
        "itemization_coverage": {
            "itemized_amount": str(itemized_expenses),
            "unallocated_amount": str(total_expenses_with_items - itemized_expenses),
            "coverage_percent": str(itemization_coverage_percent),
        },
    }
