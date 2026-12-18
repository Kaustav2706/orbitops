-- AlterTable
ALTER TABLE "InvoiceExtraction" ADD COLUMN     "documentSha256" TEXT,
ADD COLUMN     "errorMessage" TEXT,
ADD COLUMN     "extractionMethod" TEXT,
ADD COLUMN     "extractionStatus" TEXT NOT NULL DEFAULT 'SUCCEEDED',
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "latencyMs" INTEGER;

-- CreateIndex
CREATE INDEX "InvoiceExtraction_invoiceId_documentSha256_idx" ON "InvoiceExtraction"("invoiceId", "documentSha256");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceExtraction_invoiceId_idempotencyKey_key" ON "InvoiceExtraction"("invoiceId", "idempotencyKey");
