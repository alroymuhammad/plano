CREATE TABLE "analysis_document" (
	"id" text PRIMARY KEY NOT NULL,
	"analystId" text NOT NULL,
	"title" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analysis_document" ADD CONSTRAINT "analysis_document_analystId_user_id_fk" FOREIGN KEY ("analystId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analysis_document_analystId_updatedAt_idx" ON "analysis_document" USING btree ("analystId","updatedAt");