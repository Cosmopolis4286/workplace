-- CreateTable
CREATE TABLE "community_captains" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "municipality" TEXT NOT NULL,
    "parish" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_captains_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "community_captains_municipality_idx" ON "community_captains"("municipality");

-- CreateIndex
CREATE UNIQUE INDEX "community_captains_userId_municipality_parish_key" ON "community_captains"("userId", "municipality", "parish");

-- AddForeignKey
ALTER TABLE "community_captains" ADD CONSTRAINT "community_captains_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

