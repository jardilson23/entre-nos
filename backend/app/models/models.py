import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (Boolean, Date, DateTime, ForeignKey, Index, Integer, Numeric, String, Text,
                        UniqueConstraint, func)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base

Money = Numeric(14, 2)


def pk():
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def fk(table: str, nullable=False, ondelete="CASCADE"):
    return mapped_column(UUID(as_uuid=True), ForeignKey(f"{table}.id", ondelete=ondelete), nullable=nullable)


class Timestamps:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(),
                                                 onupdate=func.now())


class User(Base, Timestamps):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = pk()
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    accepted_terms_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notification_prefs: Mapped[dict] = mapped_column(JSONB, default=dict)


class PasswordResetToken(Base, Timestamps):
    __tablename__ = "password_reset_tokens"
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Couple(Base, Timestamps):
    __tablename__ = "couples"
    id: Mapped[uuid.UUID] = pk()
    name: Mapped[str] = mapped_column(String(120))
    split_mode: Mapped[str] = mapped_column(String(20), default="equal")  # equal | proportional
    created_by: Mapped[uuid.UUID] = fk("users", ondelete="RESTRICT")
    plan: Mapped[str] = mapped_column(String(20), default="free")  # evolução comercial futura
    members: Mapped[list["CoupleMembership"]] = relationship(back_populates="couple")


class CoupleMembership(Base, Timestamps):
    __tablename__ = "couple_memberships"
    __table_args__ = (UniqueConstraint("user_id", name="uq_membership_user"),)
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    user_id: Mapped[uuid.UUID] = fk("users")
    role: Mapped[str] = mapped_column(String(20), default="member")  # owner | member
    # Renda mensal de referência, informada voluntariamente para a divisão proporcional.
    income_reference: Mapped[Decimal] = mapped_column(Money, default=0)
    couple: Mapped[Couple] = relationship(back_populates="members")
    user: Mapped[User] = relationship()


class CoupleInvitation(Base, Timestamps):
    __tablename__ = "couple_invitations"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_by: Mapped[uuid.UUID] = fk("users")
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    used_by: Mapped[uuid.UUID | None] = fk("users", nullable=True, ondelete="SET NULL")
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class Category(Base, Timestamps):
    __tablename__ = "categories"
    __table_args__ = (UniqueConstraint("couple_id", "name", name="uq_category_name"),)
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    name: Mapped[str] = mapped_column(String(60))
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)


class SalarySchedule(Base, Timestamps):
    __tablename__ = "salary_schedules"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    user_id: Mapped[uuid.UUID] = fk("users")
    description: Mapped[str] = mapped_column(String(120), default="Salário")
    amount: Mapped[Decimal] = mapped_column(Money)
    day_of_month: Mapped[int] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    visibility: Mapped[str] = mapped_column(String(10), default="private")


class Income(Base, Timestamps):
    __tablename__ = "incomes"
    __table_args__ = (
        UniqueConstraint("schedule_id", "schedule_month", name="uq_income_schedule_month"),
        Index("ix_income_couple_date", "couple_id", "expected_date"),
    )
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    owner_id: Mapped[uuid.UUID] = fk("users")
    description: Mapped[str] = mapped_column(String(160))
    kind: Mapped[str] = mapped_column(String(30), default="salary")
    amount: Mapped[Decimal] = mapped_column(Money)
    expected_date: Mapped[date] = mapped_column(Date)
    received_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="expected")  # expected | received
    recurrence: Mapped[str] = mapped_column(String(20), default="none")
    visibility: Mapped[str] = mapped_column(String(10), default="private")
    schedule_id: Mapped[uuid.UUID | None] = fk("salary_schedules", nullable=True, ondelete="SET NULL")
    schedule_month: Mapped[str | None] = mapped_column(String(7))


class RecurringTransaction(Base, Timestamps):
    __tablename__ = "recurring_transactions"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    owner_id: Mapped[uuid.UUID] = fk("users")
    name: Mapped[str] = mapped_column(String(160))
    amount: Mapped[Decimal] = mapped_column(Money)
    category_id: Mapped[uuid.UUID | None] = fk("categories", nullable=True, ondelete="SET NULL")
    day_of_month: Mapped[int] = mapped_column(Integer)
    visibility: Mapped[str] = mapped_column(String(10), default="shared")
    split_mode: Mapped[str] = mapped_column(String(20), default="equal")
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Expense(Base, Timestamps):
    __tablename__ = "expenses"
    __table_args__ = (
        UniqueConstraint("recurring_id", "recurring_month", name="uq_expense_recurring_month"),
        Index("ix_expense_couple_due", "couple_id", "due_date"),
    )
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    owner_id: Mapped[uuid.UUID] = fk("users")  # responsável / quem paga
    name: Mapped[str] = mapped_column(String(160))
    amount: Mapped[Decimal] = mapped_column(Money)
    category_id: Mapped[uuid.UUID | None] = fk("categories", nullable=True, ondelete="SET NULL")
    due_date: Mapped[date] = mapped_column(Date)
    paid_date: Mapped[date | None] = mapped_column(Date)
    payment_method: Mapped[str | None] = mapped_column(String(40))
    recurrence: Mapped[str] = mapped_column(String(20), default="none")
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | paid
    notes: Mapped[str | None] = mapped_column(Text)
    visibility: Mapped[str] = mapped_column(String(10), default="shared")  # private | shared
    split_mode: Mapped[str] = mapped_column(String(20), default="equal")  # equal|proportional|custom
    recurring_id: Mapped[uuid.UUID | None] = fk("recurring_transactions", nullable=True, ondelete="SET NULL")
    recurring_month: Mapped[str | None] = mapped_column(String(7))
    category: Mapped[Category | None] = relationship()
    splits: Mapped[list["ExpenseSplit"]] = relationship(cascade="all, delete-orphan")


class ExpenseSplit(Base):
    __tablename__ = "expense_splits"
    __table_args__ = (UniqueConstraint("expense_id", "user_id", name="uq_split_user"),)
    id: Mapped[uuid.UUID] = pk()
    expense_id: Mapped[uuid.UUID] = fk("expenses")
    user_id: Mapped[uuid.UUID] = fk("users")
    amount: Mapped[Decimal] = mapped_column(Money)


class Debt(Base, Timestamps):
    __tablename__ = "debts"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    owner_id: Mapped[uuid.UUID] = fk("users")
    description: Mapped[str] = mapped_column(String(160))
    creditor: Mapped[str] = mapped_column(String(120))
    purpose: Mapped[str] = mapped_column(String(20), default="house")  # house|personal|travel|other
    original_amount: Mapped[Decimal] = mapped_column(Money)
    balance: Mapped[Decimal] = mapped_column(Money)
    installments_total: Mapped[int] = mapped_column(Integer, default=1)
    installments_paid: Mapped[int] = mapped_column(Integer, default=0)
    installment_amount: Mapped[Decimal] = mapped_column(Money)
    interest_rate_monthly: Mapped[Decimal] = mapped_column(Numeric(7, 4), default=0)
    next_due_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(20), default="open")  # open | paid
    visibility: Mapped[str] = mapped_column(String(10), default="shared")
    payments: Mapped[list["DebtPayment"]] = relationship(cascade="all, delete-orphan",
                                                         order_by="DebtPayment.paid_on.desc()")


class DebtPayment(Base, Timestamps):
    __tablename__ = "debt_payments"
    id: Mapped[uuid.UUID] = pk()
    debt_id: Mapped[uuid.UUID] = fk("debts")
    paid_by: Mapped[uuid.UUID] = fk("users")
    amount: Mapped[Decimal] = mapped_column(Money)
    paid_on: Mapped[date] = mapped_column(Date)


class Goal(Base, Timestamps):
    __tablename__ = "goals"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    created_by: Mapped[uuid.UUID] = fk("users")
    name: Mapped[str] = mapped_column(String(120))
    kind: Mapped[str] = mapped_column(String(30), default="other")
    description: Mapped[str | None] = mapped_column(Text)
    target_amount: Mapped[Decimal] = mapped_column(Money)
    deadline: Mapped[date | None] = mapped_column(Date)
    monthly_contribution: Mapped[Decimal] = mapped_column(Money, default=0)
    contributions: Mapped[list["GoalContribution"]] = relationship(
        cascade="all, delete-orphan", order_by="GoalContribution.contributed_on.desc()")


class GoalContribution(Base, Timestamps):
    __tablename__ = "goal_contributions"
    id: Mapped[uuid.UUID] = pk()
    goal_id: Mapped[uuid.UUID] = fk("goals")
    user_id: Mapped[uuid.UUID] = fk("users")
    amount: Mapped[Decimal] = mapped_column(Money)
    contributed_on: Mapped[date] = mapped_column(Date)


class MonthlyBudget(Base, Timestamps):
    __tablename__ = "monthly_budgets"
    __table_args__ = (UniqueConstraint("couple_id", "month", name="uq_budget_month"),)
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    month: Mapped[str] = mapped_column(String(7))
    total_income: Mapped[Decimal] = mapped_column(Money, default=0)
    status: Mapped[str] = mapped_column(String(24), default="draft")
    approvals: Mapped[list] = mapped_column(JSONB, default=list)
    allocations: Mapped[list["BudgetAllocation"]] = relationship(cascade="all, delete-orphan")


class BudgetAllocation(Base):
    __tablename__ = "budget_allocations"
    id: Mapped[uuid.UUID] = pk()
    budget_id: Mapped[uuid.UUID] = fk("monthly_budgets")
    bucket: Mapped[str] = mapped_column(String(30))  # house|personal|debts|emergency|travel|free|goal:<id>
    label: Mapped[str] = mapped_column(String(80))
    amount: Mapped[Decimal] = mapped_column(Money, default=0)
    # Contribuição individual planejada: {user_id: valor}
    split: Mapped[dict] = mapped_column(JSONB, default=dict)


class Notification(Base, Timestamps):
    __tablename__ = "notifications"
    __table_args__ = (UniqueConstraint("user_id", "dedupe_key", name="uq_notification_dedupe"),)
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users")
    couple_id: Mapped[uuid.UUID | None] = fk("couples", nullable=True)
    type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(160))
    body: Mapped[str] = mapped_column(Text)
    link: Mapped[str | None] = mapped_column(String(120))
    dedupe_key: Mapped[str | None] = mapped_column(String(160))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class FinancialReview(Base, Timestamps):
    __tablename__ = "financial_reviews"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    created_by: Mapped[uuid.UUID] = fk("users")
    month: Mapped[str] = mapped_column(String(7))
    goals_next_month: Mapped[str | None] = mapped_column(Text)
    attention_points: Mapped[str | None] = mapped_column(Text)
    notes: Mapped[str | None] = mapped_column(Text)
    snapshot: Mapped[dict] = mapped_column(JSONB, default=dict)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[uuid.UUID] = pk()
    couple_id: Mapped[uuid.UUID] = fk("couples")
    user_id: Mapped[uuid.UUID | None] = fk("users", nullable=True, ondelete="SET NULL")
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(40))
    action: Mapped[str] = mapped_column(String(30))
    detail: Mapped[dict] = mapped_column(JSONB, default=dict)
    visibility: Mapped[str] = mapped_column(String(10), default="shared")
    created_by_user: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class EducationalContent(Base, Timestamps):
    __tablename__ = "educational_contents"
    id: Mapped[uuid.UUID] = pk()
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text)
    minutes: Mapped[int] = mapped_column(Integer, default=5)
    challenge: Mapped[str | None] = mapped_column(Text)
    position: Mapped[int] = mapped_column(Integer, default=0)


class EducationalProgress(Base, Timestamps):
    __tablename__ = "educational_progress"
    __table_args__ = (UniqueConstraint("user_id", "content_id", name="uq_progress"),)
    id: Mapped[uuid.UUID] = pk()
    user_id: Mapped[uuid.UUID] = fk("users")
    content_id: Mapped[uuid.UUID] = fk("educational_contents")
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    challenge_done: Mapped[bool] = mapped_column(Boolean, default=False)
