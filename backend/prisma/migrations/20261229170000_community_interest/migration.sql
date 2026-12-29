-- «Yo también» en Nexo: un vecino suma su interés a un pedido o aviso sin
-- escribir un comentario. Una vez por persona y publicación.
CREATE TABLE "community_post_interests" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "community_post_interests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "community_post_interests_postId_userId_key" ON "community_post_interests"("postId", "userId");
CREATE INDEX "community_post_interests_userId_idx" ON "community_post_interests"("userId");

ALTER TABLE "community_post_interests" ADD CONSTRAINT "community_post_interests_postId_fkey" FOREIGN KEY ("postId") REFERENCES "community_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "community_post_interests" ADD CONSTRAINT "community_post_interests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
