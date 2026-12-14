from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


class TransactionItem(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    normalized_name: str | None = Field(default=None, max_length=160)
    category: str = Field(min_length=1, max_length=100)
    unit: str | None = Field(default=None, max_length=20)
    quantity: Decimal | None = Field(default=None, gt=0, decimal_places=3)
    unit_price: Decimal | None = Field(default=None, ge=0, decimal_places=2)
    amount: Decimal = Field(gt=0, decimal_places=2)


class Transaction(BaseModel):
    amount: Decimal = Field(gt=0)
    type: Literal["income", "expense"]
    category: str
    description: str = ""
    transaction_date: date
    # None means an older client did not send itemization; [] explicitly clears it.
    items: list[TransactionItem] | None = None


class Budget(BaseModel):
    category: str
    monthly_limit: Decimal = Field(gt=0)


class BudgetCreate(Budget):
    month: date


class BudgetResponse(Budget):
    month: date


class FinancialSummary(BaseModel):
    total_income: Decimal
    total_expenses: Decimal
    balance: Decimal


class CategoryExpense(BaseModel):
    category: str
    amount: Decimal


class MonthlyReport(BaseModel):
    month: date
    total_income: Decimal
    total_expenses: Decimal
    balance: Decimal
    expenses_by_category: list[CategoryExpense]
