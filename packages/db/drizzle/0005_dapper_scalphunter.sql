CREATE TYPE "public"."document_ingest_status" AS ENUM('ingesting', 'ready', 'failed');--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "ingestStatus" "document_ingest_status" DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN "ingestError" text;