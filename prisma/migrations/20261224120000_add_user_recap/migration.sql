-- CreateTable
CREATE TABLE "public"."user_recap" (
    "user_id" TEXT NOT NULL,
    "airport_ids" INTEGER[] NOT NULL,
    "dismissed_year" INTEGER,

    CONSTRAINT "user_recap_pkey" PRIMARY KEY ("user_id")
);

-- AddForeignKey
ALTER TABLE "public"."user_recap" ADD CONSTRAINT "user_recap_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
