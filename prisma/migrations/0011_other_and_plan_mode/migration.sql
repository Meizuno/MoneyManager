-- Every user has an "Other" category for income and one for expenses, and
-- one way of planning for all expense categories at once.
--
-- "Other" is created on the first read of a user's categories
-- (server/utils/*-categories.ts); the partial unique indexes keep it to
-- one per user and list, whoever races to create it. It cannot be deleted.
-- In a plan by share it takes what the other categories leave of 100%; in a
-- plan by amounts it has none.

ALTER TABLE "expense_categories" ADD COLUMN "is_other" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "income_categories" ADD COLUMN "is_other" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "expense_categories_one_other" ON "expense_categories" ("user_id") WHERE "is_other";
CREATE UNIQUE INDEX "income_categories_one_other" ON "income_categories" ("user_id") WHERE "is_other";

-- How a user plans: every expense category a share of the month's income
-- ('percent'), or every one an exact amount ('amount'). No row is 'percent'.
CREATE TABLE "budget_plans" (
    "user_id" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'percent',
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "budget_plans_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "budget_plans_mode" CHECK ("mode" IN ('percent', 'amount'))
);
