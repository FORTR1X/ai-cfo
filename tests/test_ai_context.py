
from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock, patch

from app.ai_context import get_financial_context


def create_mock_connection(totals, categories, budgets):
    """Создаёт имитацию подключения к базе данных."""

    connection = MagicMock()
    cursor = MagicMock()

    connection.__enter__.return_value = connection
    connection.__exit__.return_value = None

    connection.cursor.return_value.__enter__.return_value = cursor
    connection.cursor.return_value.__exit__.return_value = None

    cursor.fetchone.return_value = totals
    cursor.fetchall.side_effect = [categories, budgets]

    return connection, cursor


@patch("app.ai_context.get_connection")
def test_financial_context_with_budget(mock_get_connection):
    """Проверяет расчёт доходов, расходов и бюджета."""

    connection, cursor = create_mock_connection(
        totals=(Decimal("3000"), Decimal("510")),
        categories=[
            ("food", Decimal("500")),
            ("test", Decimal("10")),
        ],
        budgets=[
            ("food", Decimal("600")),
        ],
    )

    mock_get_connection.return_value = connection

    result = get_financial_context(
        {"id": "test-user"},
        date(2026, 12, 13),
    )

    assert result["month"] == "2026-12-01"
    assert result["total_income"] == "3000"
    assert result["total_expenses"] == "510"
    assert result["balance"] == "2490"

    assert result["expenses_by_category"] == [
        {"category": "food", "amount": "500"},
        {"category": "test", "amount": "10"},
    ]

    assert result["budgets"] == [
        {
            "category": "food",
            "limit": "600",
            "spent": "500",
            "remaining": "100",
            "exceeded": False,
        }
    ]

    mock_get_connection.assert_called_once_with({"id": "test-user"})


@patch("app.ai_context.get_connection")
def test_financial_context_without_budgets(mock_get_connection):
    """Проверяет работу при отсутствии бюджетов."""

    connection, cursor = create_mock_connection(
        totals=(Decimal("6000"), Decimal("1210")),
        categories=[
            ("food", Decimal("1200")),
            ("test", Decimal("10")),
        ],
        budgets=[],
    )

    mock_get_connection.return_value = connection

    result = get_financial_context(
        {"id": "test-user"},
        date(2026, 12, 1),
    )

    assert result["total_income"] == "6000"
    assert result["total_expenses"] == "1210"
    assert result["balance"] == "4790"
    assert result["budgets"] == []
    assert len(result["expenses_by_category"]) == 2


@patch("app.ai_context.get_connection")
def test_financial_context_without_transactions(mock_get_connection):
    """Проверяет работу при отсутствии операций и бюджетов."""

    connection, cursor = create_mock_connection(
        totals=(Decimal("0"), Decimal("0")),
        categories=[],
        budgets=[],
    )

    mock_get_connection.return_value = connection

    result = get_financial_context(
        {"id": "test-user"},
        date(2027, 1, 15),
    )

    assert result == {
        "month": "2027-01-01",
        "total_income": "0",
        "total_expenses": "0",
        "balance": "0",
        "expenses_by_category": [],
        "budgets": [],
    }
