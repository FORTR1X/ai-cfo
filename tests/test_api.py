
from decimal import Decimal
from datetime import date

from fastapi.testclient import TestClient

from app.main import app
from app.models import Transaction


client = TestClient(app)


# Тестовые данные в правильном формате Pydantic
test_transactions = [
    Transaction(
        amount=Decimal("3000.00"),
        type="income",
        category="salary",
        description="Test salary",
        transaction_date=date(2026, 12, 13),
    ),
    Transaction(
        amount=Decimal("500.00"),
        type="expense",
        category="food",
        description="Test food",
        transaction_date=date(2026, 12, 13),
    ),
]


def mock_get_transactions():
    return test_transactions


def test_home():
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["message"] == "AI CFO is running"


def test_balance(monkeypatch):
    monkeypatch.setattr(
        "app.main.get_transactions",
        mock_get_transactions
    )

    response = client.get("/balance")

    assert response.status_code == 200
    assert Decimal(str(response.json()["balance"])) == Decimal("2500")


def test_expenses(monkeypatch):
    monkeypatch.setattr(
        "app.main.get_transactions",
        mock_get_transactions
    )

    response = client.get("/expenses")

    assert response.status_code == 200
    assert Decimal(str(response.json()["food"])) == Decimal("500")


def test_budget_check(monkeypatch):
    monkeypatch.setattr(
        "app.main.get_transactions",
        mock_get_transactions
    )

    response = client.post(
        "/budget/check",
        json={
            "category": "food",
            "monthly_limit": 600
        }
    )

    assert response.status_code == 200

    data = response.json()

    assert data["spent"] == 500
    assert data["remaining"] == 100
    assert data["exceeded"] is False
