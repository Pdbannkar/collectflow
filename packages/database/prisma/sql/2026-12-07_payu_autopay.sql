-- DropForeignKey
ALTER TABLE "mandates" DROP CONSTRAINT "mandates_gatewayAccountId_fkey";

-- DropForeignKey
ALTER TABLE "payment_attempts" DROP CONSTRAINT "payment_attempts_gatewayAccountId_fkey";

-- AlterTable
ALTER TABLE "businesses" ADD COLUMN     "payuChildKey" TEXT,
ADD COLUMN     "settings" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "payment_schedules" ADD COLUMN     "lateFeeWaived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payuPreDebitAmount" DECIMAL(12,2),
ADD COLUMN     "payuPreDebitAt" TIMESTAMP(3),
ADD COLUMN     "promiseDate" TIMESTAMP(3),
ADD COLUMN     "promiseMadeOn" TIMESTAMP(3),
ADD COLUMN     "promiseNote" TEXT;

-- AlterTable
ALTER TABLE "mandates" ADD COLUMN     "authToken" TEXT,
ADD COLUMN     "irrevocable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "registrationTxnId" TEXT,
ALTER COLUMN "gatewayAccountId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "payment_attempts" ADD COLUMN     "manual" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "platformFee" DECIMAL(10,2),
ADD COLUMN     "splitStatus" TEXT,
ALTER COLUMN "gatewayAccountId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "manual_collections" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "scheduleId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "date" DATE NOT NULL,
    "mode" TEXT NOT NULL,
    "ref" TEXT,
    "by" TEXT,
    "note" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manual_collections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "manual_collections_businessId_idx" ON "manual_collections"("businessId");

-- CreateIndex
CREATE INDEX "manual_collections_customerId_idx" ON "manual_collections"("customerId");

-- CreateIndex
CREATE INDEX "manual_collections_scheduleId_idx" ON "manual_collections"("scheduleId");

-- CreateIndex
CREATE UNIQUE INDEX "mandates_authToken_key" ON "mandates"("authToken");

-- CreateIndex
CREATE UNIQUE INDEX "mandates_registrationTxnId_key" ON "mandates"("registrationTxnId");

-- AddForeignKey
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_gatewayAccountId_fkey" FOREIGN KEY ("gatewayAccountId") REFERENCES "gateway_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_gatewayAccountId_fkey" FOREIGN KEY ("gatewayAccountId") REFERENCES "gateway_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_collections" ADD CONSTRAINT "manual_collections_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_collections" ADD CONSTRAINT "manual_collections_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_collections" ADD CONSTRAINT "manual_collections_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "payment_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Supabase: keep the new table off the public REST API (the API connects as the owner, which bypasses RLS)
ALTER TABLE "manual_collections" ENABLE ROW LEVEL SECURITY;
