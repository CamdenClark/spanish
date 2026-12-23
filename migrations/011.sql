-- 007 supplied the starter and chapter cards. Include the rest of the
-- pre-split vocabulary once, without replacing either learner's reviews.
CREATE TABLE IF NOT EXISTS deck_setup (learner TEXT PRIMARY KEY REFERENCES user(id));
INSERT OR IGNORE INTO cards(learner,id,spanish,english,example,translation,chapter_key)
  SELECT 'aaron',id,spanish,english,example,translation,chapter_key FROM cards
  WHERE learner='camden' AND NOT EXISTS (SELECT 1 FROM deck_setup WHERE learner='aaron')
  ORDER BY rowid;
INSERT OR IGNORE INTO deck_setup VALUES ('aaron');
