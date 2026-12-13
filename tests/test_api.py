
from decimal import Decimal
from datetime import date

from fastapi.testclient import TestClient

from app.main import app, get_current_user
from app.models import Transaction


test_user = {
    "sub": "54a19b05-b882-4001-8734-e0496f1c492a",
    "email": "test@example.com",
    "role": "authenticated",
}


app.dependency_overrides[get_current_user] = lambda: test_user

client = TestClient(app)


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


def mock_get_transactions(current_user):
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

    assert Decimal(str(data["spent"])) == Decimal("500")
    assert Decimal(str(data["remaining"])) == Decimal("100")
    assert data["exceeded"] is False


def test_ai_financial_review_requires_auth():
    """Проверяет, что финансовый анализ недоступен без JWT."""

    app.dependency_overrides.pop(get_current_user, None)

    try:
        response = client.post(
            "/ai/financial-review",
            json={
                "month": "2026-12-01",
                "message": "Проанализируй мои финансы."
            }
        )

        assert response.status_code == 401

    finally:
        app.dependency_overrides[get_current_user] = lambda: test_user
