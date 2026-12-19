-- «Se busca»: el comprador publica lo que necesita y los comercios del municipio responden.
CREATE TYPE "WantedStatus" AS ENUM ('OPEN', 'CLOSED');

CREATE TABLE "wanted_posts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" VARCHAR(200) NOT NULL,
    "municipality" TEXT,
    "parish" TEXT,
    "status" "WantedStatus" NOT NULL DEFAULT 'OPEN',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "wanted_posts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "wanted_posts_status_municipality_expiresAt_idx" ON "wanted_posts"("status", "municipality", "expiresAt");
CREATE INDEX "wanted_posts_userId_status_idx" ON "wanted_posts"("userId", "status");

ALTER TABLE "wanted_posts" ADD CONSTRAINT "wanted_posts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "wanted_responses" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "commerceId" TEXT NOT NULL,
    "message" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "wanted_responses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "wanted_responses_postId_commerceId_key" ON "wanted_responses"("postId", "commerceId");
CREATE INDEX "wanted_responses_commerceId_idx" ON "wanted_responses"("commerceId");

ALTER TABLE "wanted_responses" ADD CONSTRAINT "wanted_responses_postId_fkey" FOREIGN KEY ("postId") REFERENCES "wanted_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "wanted_responses" ADD CONSTRAINT "wanted_responses_commerceId_fkey" FOREIGN KEY ("commerceId") REFERENCES "commerces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
