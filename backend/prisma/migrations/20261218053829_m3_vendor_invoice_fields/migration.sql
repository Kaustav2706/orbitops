-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "description" TEXT;

-- AlterTable
ALTER TABLE "Vendor" ADD COLUMN     "contactDetails" TEXT,
ADD COLUMN     "email" TEXT;
