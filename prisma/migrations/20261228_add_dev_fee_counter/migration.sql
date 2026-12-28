-- CreateTable
CREATE TABLE "DevFeeCounter" (
    "id" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevFeeCounter_pkey" PRIMARY KEY ("id")
);
