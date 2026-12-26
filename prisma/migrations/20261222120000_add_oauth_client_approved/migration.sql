ALTER TABLE "public"."oauth_client" ADD COLUMN "approved" BOOLEAN NOT NULL DEFAULT false;

-- Every client with a grant was approved by a user
UPDATE "public"."oauth_client" SET "approved" = true WHERE "id" IN (SELECT "client_id" FROM "public"."oauth_grant");
