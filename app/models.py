
from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field


class Transaction(BaseModel):
    amount: Decimal = Field(gt=0)
    type: Literal["income", "expense"]
    category: str
    description: str = ""
    transaction_date: date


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
