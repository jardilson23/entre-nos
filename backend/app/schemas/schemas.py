import re
import uuid
from datetime import date
from decimal import Decimal
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Visibility = Literal["private", "shared"]
SplitMode = Literal["equal", "proportional", "custom"]
Positive = Field(gt=0, max_digits=14, decimal_places=2)
NonNeg = Field(ge=0, max_digits=14, decimal_places=2)
MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


class In(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


def _password_rules(v: str) -> str:
    if len(v) < 8 or not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
        raise ValueError("A senha deve ter ao menos 8 caracteres, com letras e números.")
    return v


class RegisterIn(In):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str
    password_confirm: str
    accept_terms: bool
    invite_token: Optional[str] = None

    @field_validator("password")
    @classmethod
    def _pw(cls, v):
        return _password_rules(v)

    @model_validator(mode="after")
    def _check(self):
        if self.password != self.password_confirm:
            raise ValueError("As senhas não coincidem.")
        if not self.accept_terms:
            raise ValueError("É necessário aceitar os termos de uso.")
        return self


class LoginIn(In):
    email: EmailStr
    password: str


class ForgotIn(In):
    email: EmailStr


class ResetIn(In):
    token: str
    password: str

    @field_validator("password")
    @classmethod
    def _pw(cls, v):
        return _password_rules(v)


class PrefsIn(In):
    prefs: dict[str, bool]


class CoupleCreateIn(In):
    name: str = Field(default="Nosso espaço", min_length=2, max_length=120)
    split_mode: Literal["equal", "proportional"] = "equal"
    income_reference: Decimal = Field(default=Decimal(0), ge=0, max_digits=14, decimal_places=2)


class CoupleUpdateIn(In):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    split_mode: Optional[Literal["equal", "proportional"]] = None


class MeIncomeRefIn(In):
    income_reference: Decimal = NonNeg


class CategoryIn(In):
    name: str = Field(min_length=2, max_length=60)


class IncomeIn(In):
    description: str = Field(min_length=1, max_length=160)
    kind: str = "other"
    amount: Decimal = Positive
    expected_date: date
    received_date: Optional[date] = None
    recurrence: Literal["none", "monthly", "weekly"] = "none"
    visibility: Visibility = "private"
    status: Literal["expected", "received"] = "expected"


class IncomeUpdateIn(In):
    description: Optional[str] = Field(default=None, max_length=160)
    amount: Optional[Decimal] = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    expected_date: Optional[date] = None
    visibility: Optional[Visibility] = None
    recurrence: Optional[Literal["none", "monthly", "weekly"]] = None


class ConfirmIn(In):
    received_date: Optional[date] = None
    amount: Optional[Decimal] = Field(default=None, gt=0, max_digits=14, decimal_places=2)


class SalaryIn(In):
    description: str = Field(default="Salário", max_length=120)
    amount: Decimal = Positive
    day_of_month: int = Field(ge=1, le=31)
    active: bool = True
    visibility: Visibility = "private"


class ExpenseIn(In):
    name: str = Field(min_length=1, max_length=160)
    amount: Decimal = Positive
    category_id: Optional[uuid.UUID] = None
    due_date: date
    paid_date: Optional[date] = None
    payment_method: Optional[str] = Field(default=None, max_length=40)
    recurrence: Literal["none", "monthly", "weekly"] = "none"
    notes: Optional[str] = None
    visibility: Visibility = "shared"
    split_mode: SplitMode = "equal"
    payer_id: Optional[uuid.UUID] = None  # responsável pelo pagamento (padrão: quem cria)
    custom_split: Optional[dict[uuid.UUID, Decimal]] = None


class ExpenseUpdateIn(In):
    name: Optional[str] = Field(default=None, max_length=160)
    amount: Optional[Decimal] = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    category_id: Optional[uuid.UUID] = None
    due_date: Optional[date] = None
    payment_method: Optional[str] = None
    notes: Optional[str] = None
    split_mode: Optional[SplitMode] = None
    custom_split: Optional[dict[uuid.UUID, Decimal]] = None


class PayIn(In):
    paid_date: Optional[date] = None
    payment_method: Optional[str] = None


class RecurringIn(In):
    name: str = Field(min_length=1, max_length=160)
    amount: Decimal = Positive
    category_id: Optional[uuid.UUID] = None
    day_of_month: int = Field(ge=1, le=31)
    visibility: Visibility = "shared"
    split_mode: Literal["equal", "proportional"] = "equal"


class DebtIn(In):
    description: str = Field(min_length=1, max_length=160)
    creditor: str = Field(min_length=1, max_length=120)
    purpose: Literal["house", "personal", "travel", "other"] = "house"
    original_amount: Decimal = Positive
    balance: Optional[Decimal] = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    installments_total: int = Field(default=1, ge=1, le=600)
    installments_paid: int = Field(default=0, ge=0)
    installment_amount: Decimal = Positive
    interest_rate_monthly: Decimal = Field(default=Decimal(0), ge=0, le=100)
    next_due_date: Optional[date] = None
    visibility: Visibility = "shared"

    @model_validator(mode="after")
    def _chk(self):
        if self.installments_paid > self.installments_total:
            raise ValueError("Parcelas pagas não pode exceder o total de parcelas.")
        return self


class DebtPaymentIn(In):
    amount: Optional[Decimal] = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    paid_on: Optional[date] = None


class PlannerIn(In):
    extra_monthly: Decimal = Field(default=Decimal(0), ge=0, max_digits=14, decimal_places=2)


class GoalIn(In):
    name: str = Field(min_length=2, max_length=120)
    kind: Literal["travel", "emergency", "house", "wedding", "vehicle", "other"] = "other"
    description: Optional[str] = None
    target_amount: Decimal = Positive
    deadline: Optional[date] = None
    monthly_contribution: Decimal = Field(default=Decimal(0), ge=0, max_digits=14, decimal_places=2)


class GoalUpdateIn(In):
    name: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = None
    target_amount: Optional[Decimal] = Field(default=None, gt=0, max_digits=14, decimal_places=2)
    deadline: Optional[date] = None
    monthly_contribution: Optional[Decimal] = Field(default=None, ge=0, max_digits=14, decimal_places=2)


class ContributionIn(In):
    amount: Decimal = Positive
    contributed_on: Optional[date] = None


class AllocationIn(In):
    bucket: str = Field(max_length=30)
    label: str = Field(max_length=80)
    amount: Decimal = NonNeg
    split: dict[str, Decimal] = Field(default_factory=dict)


class BudgetIn(In):
    total_income: Decimal = NonNeg
    allocations: list[AllocationIn]


class ReviewIn(In):
    month: str
    goals_next_month: Optional[str] = None
    attention_points: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("month")
    @classmethod
    def _m(cls, v):
        if not MONTH_RE.match(v):
            raise ValueError("Mês inválido (use AAAA-MM).")
        return v


class PurchaseIn(In):
    price: Decimal = Positive
    payment: Literal["cash", "installments"] = "cash"
    installments: int = Field(default=1, ge=1, le=60)
    shared: bool = True


class AskIn(In):
    question: str = Field(min_length=3, max_length=300)
