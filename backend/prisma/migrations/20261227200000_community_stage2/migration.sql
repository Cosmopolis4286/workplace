-- AlterTable
ALTER TABLE "community_posts" ADD COLUMN     "photos" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "community_comments" ADD COLUMN     "helpful" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "community_follows" (
    "id" TEXT NOT NULL,
    "followerId" TEXT NOT NULL,
    "followedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_follows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "community_follows_followedId_idx" ON "community_follows"("followedId");

-- CreateIndex
CREATE UNIQUE INDEX "community_follows_followerId_followedId_key" ON "community_follows"("followerId", "followedId");

-- AddForeignKey
ALTER TABLE "community_follows" ADD CONSTRAINT "community_follows_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "community_follows" ADD CONSTRAINT "community_follows_followedId_fkey" FOREIGN KEY ("followedId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

