-- An expense category may plan an exact amount each month instead of a
-- share of the month's income: rent, a loan, a subscription. NULL keeps it
-- a share (`percent`), which is what every category so far is.

ALTER TABLE "expense_categories" ADD COLUMN "amount" DECIMAL(10,2);
