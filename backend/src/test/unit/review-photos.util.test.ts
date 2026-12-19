import { mkdirSync, writeFileSync, existsSync, rmSync } from 'fs';
import { join } from 'path';
import {
  REVIEW_PHOTO_PATTERN,
  existingReviewPhotos,
  removeReviewPhotos,
  reviewPhotoFilePath,
} from '../../common/utils/review-photos.util';

describe('review-photos.util', () => {
  const dir = join(process.cwd(), 'uploads', 'reviews');
  const names = ['t-a.jpg', 't-b.png', 't-c.webp', 't-d.jpg'];

  beforeAll(() => {
    mkdirSync(dir, { recursive: true });
    names.forEach((n) => writeFileSync(join(dir, n), 'x'));
  });
  afterAll(() => {
    names.forEach((n) => rmSync(join(dir, n), { force: true }));
  });

  it('solo acepta rutas propias de /uploads/reviews', () => {
    expect(REVIEW_PHOTO_PATTERN.test('/uploads/reviews/1-2.jpg')).toBe(true);
    expect(REVIEW_PHOTO_PATTERN.test('https://evil.com/x.jpg')).toBe(false);
    expect(REVIEW_PHOTO_PATTERN.test('/uploads/reviews/../../.env')).toBe(
      false
    );
    expect(REVIEW_PHOTO_PATTERN.test('/uploads/covers/1.jpg')).toBe(false);
  });

  it('reviewPhotoFilePath rechaza traversal', () => {
    expect(reviewPhotoFilePath('/uploads/reviews/..%2f.env')).toBeNull();
    expect(reviewPhotoFilePath('/uploads/reviews/t-a.jpg')).toContain(
      't-a.jpg'
    );
  });

  it('existingReviewPhotos descarta inexistentes, repetidas y limita a 3', () => {
    const out = existingReviewPhotos([
      '/uploads/reviews/t-a.jpg',
      '/uploads/reviews/t-a.jpg',
      '/uploads/reviews/nope.jpg',
      '/uploads/reviews/t-b.png',
      '/uploads/reviews/t-c.webp',
      '/uploads/reviews/t-d.jpg',
    ]);
    expect(out).toEqual([
      '/uploads/reviews/t-a.jpg',
      '/uploads/reviews/t-b.png',
      '/uploads/reviews/t-c.webp',
    ]);
  });

  it('removeReviewPhotos borra y no falla si no existe', async () => {
    await removeReviewPhotos([
      '/uploads/reviews/t-d.jpg',
      '/uploads/reviews/zz.jpg',
    ]);
    expect(existsSync(join(dir, 't-d.jpg'))).toBe(false);
  });
});
