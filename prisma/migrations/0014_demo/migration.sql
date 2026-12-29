-- The demo ledger's state: when it was last rebuilt, and how far its
-- generated activity has been written (server/utils/demo.ts).

-- CreateTable
CREATE TABLE "demo_state" (
    "id" INTEGER NOT NULL,
    "reset_on" TEXT NOT NULL,
    "through" TEXT NOT NULL,

    CONSTRAINT "demo_state_pkey" PRIMARY KEY ("id")
);

