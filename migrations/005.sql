CREATE TABLE IF NOT EXISTS conjugation_reviews (
  id TEXT PRIMARY KEY,
  interval INTEGER NOT NULL,
  due INTEGER NOT NULL,
  reviews INTEGER NOT NULL,
  misses INTEGER NOT NULL,
  rating TEXT NOT NULL
);
