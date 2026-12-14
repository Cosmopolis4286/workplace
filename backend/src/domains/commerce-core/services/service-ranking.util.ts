// Orden "Relevancia" del catálogo de servicios. Antes era solo "más nuevos":
// un servicio recién publicado sin reseñas quedaba arriba de uno excelente.
//
// Puntaje (0–1): calificación suavizada (60 %), trabajos completados (25 %) y
// frescura (15 %). La calificación se suaviza hacia un promedio previo para que
// una sola reseña de 5★ no supere a 40 reseñas de 4.8★.

const PRIOR_RATING = 4;
const PRIOR_WEIGHT = 5;
const COMPLETED_CAP = 20;
const FRESH_HALF_LIFE_DAYS = 90;

export interface RankInput {
  ratingAvg: number | null;
  ratingCount: number;
  completed: number;
  createdAt: Date;
}

export function smoothedRating(avg: number | null, count: number): number {
  if (!avg || count <= 0) return PRIOR_RATING;
  return (avg * count + PRIOR_RATING * PRIOR_WEIGHT) / (count + PRIOR_WEIGHT);
}

export function relevanceScore(i: RankInput, now = new Date()): number {
  const rating = smoothedRating(i.ratingAvg, i.ratingCount) / 5;
  const completed =
    Math.min(Math.max(i.completed, 0), COMPLETED_CAP) / COMPLETED_CAP;
  const ageDays = Math.max(
    0,
    (now.getTime() - i.createdAt.getTime()) / 86_400_000
  );
  const fresh = 1 / (1 + ageDays / FRESH_HALF_LIFE_DAYS);
  return rating * 0.6 + completed * 0.25 + fresh * 0.15;
}
