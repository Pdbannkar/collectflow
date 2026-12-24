-- Website enquiries that arrive on WhatsApp and are answered by the enquiry bot
CREATE TABLE "enquiries" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "profileName" TEXT,
    "name" TEXT,
    "interest" TEXT,
    "summary" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "needsHuman" BOOLEAN NOT NULL DEFAULT false,
    "botStopped" BOOLEAN NOT NULL DEFAULT false,
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "enquiries_phone_key" ON "enquiries"("phone");
CREATE INDEX "enquiries_status_lastMessageAt_idx" ON "enquiries"("status", "lastMessageAt");

CREATE TABLE "enquiry_messages" (
    "id" TEXT NOT NULL,
    "enquiryId" TEXT NOT NULL,
    "waMessageId" TEXT,
    "fromCustomer" BOOLEAN NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "enquiry_messages_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "enquiry_messages_waMessageId_key" ON "enquiry_messages"("waMessageId");
CREATE INDEX "enquiry_messages_enquiryId_createdAt_idx" ON "enquiry_messages"("enquiryId", "createdAt");
CREATE INDEX "enquiry_messages_createdAt_idx" ON "enquiry_messages"("createdAt");
ALTER TABLE "enquiry_messages" ADD CONSTRAINT "enquiry_messages_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "enquiries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase: keep the new tables off the public REST API (the API connects as the owner, which bypasses RLS)
ALTER TABLE "enquiries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "enquiry_messages" ENABLE ROW LEVEL SECURITY;
