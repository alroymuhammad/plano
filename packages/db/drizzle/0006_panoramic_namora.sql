UPDATE "document" SET "indexedAt" = "createdAt" WHERE "ingestStatus" = 'ready' AND "indexedAt" IS NULL AND EXISTS (SELECT 1 FROM "passage" WHERE "passage"."documentId" = "document"."id");--> statement-breakpoint
UPDATE "document" SET "ingestStatus" = 'failed', "ingestError" = 'Couldn’t process this PDF — retry' WHERE "ingestStatus" = 'ready' AND "indexedAt" IS NULL;--> statement-breakpoint
UPDATE "document" SET "ingestError" = NULL WHERE "ingestStatus" = 'ready' AND "ingestError" IS NOT NULL;--> statement-breakpoint
UPDATE "document" SET "ingestError" = NULL, "indexedAt" = NULL WHERE "ingestStatus" = 'ingesting' AND ("ingestError" IS NOT NULL OR "indexedAt" IS NOT NULL);--> statement-breakpoint
UPDATE "document" SET "ingestError" = coalesce("ingestError", 'Couldn’t process this PDF — retry'), "indexedAt" = NULL WHERE "ingestStatus" = 'failed' AND ("ingestError" IS NULL OR "indexedAt" IS NOT NULL);--> statement-breakpoint
ALTER TYPE "public"."document_ingest_status" ADD VALUE 'delete_failed';--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_ingest_state_check" CHECK (("document"."ingestStatus" = 'ingesting' and "document"."ingestError" is null and "document"."indexedAt" is null)
        or ("document"."ingestStatus" = 'ready' and "document"."ingestError" is null and "document"."indexedAt" is not null)
        or ("document"."ingestStatus"::text in ('failed', 'delete_failed') and "document"."ingestError" is not null and "document"."indexedAt" is null));