CREATE TABLE learner_cards (
  learner TEXT NOT NULL REFERENCES user(id),
  id TEXT NOT NULL, spanish TEXT NOT NULL, english TEXT NOT NULL,
  example TEXT NOT NULL, translation TEXT NOT NULL,
  due INTEGER DEFAULT 0, interval INTEGER DEFAULT 0, reviews INTEGER DEFAULT 0,
  misses INTEGER DEFAULT 0, rating TEXT,
  PRIMARY KEY (learner,id), UNIQUE (learner,spanish)
);
INSERT INTO learner_cards SELECT 'camden', c.* FROM cards c ORDER BY c.rowid;
-- Copy only the original starter deck. Use canonical chapter text even if a
-- personal lesson introduced the same word before chapters were installed.
INSERT INTO learner_cards(learner,id,spanish,english,example,translation)
  SELECT 'aaron',id,spanish,english,example,translation FROM cards
  WHERE id IN ('coffee','bread','water','apple','milk','house','door','book',
    'cat','dog','hello','thanks','please','today','tomorrow') ORDER BY rowid;
INSERT OR IGNORE INTO learner_cards(learner,id,spanish,english,example,translation)
  SELECT 'aaron','chapter-' || chapter || '-' || position,spanish,english,example,translation
  FROM chapters ORDER BY chapter,position;

CREATE TABLE learner_speech (
  learner TEXT NOT NULL, card TEXT NOT NULL, lang TEXT NOT NULL, wav BLOB NOT NULL,
  PRIMARY KEY (learner,card,lang),
  FOREIGN KEY (learner,card) REFERENCES learner_cards(learner,id) ON DELETE CASCADE
);
INSERT INTO learner_speech SELECT 'camden',card,lang,wav FROM speech;
DROP TABLE speech;
DROP TABLE cards;
ALTER TABLE learner_cards RENAME TO cards;
ALTER TABLE learner_speech RENAME TO speech;

CREATE TABLE assessments (learner TEXT PRIMARY KEY REFERENCES user(id), assessment TEXT NOT NULL);
INSERT INTO assessments SELECT 'camden',assessment FROM tutor WHERE id=1;
DROP TABLE tutor;

CREATE TABLE learner_forms (
  learner TEXT NOT NULL REFERENCES user(id), id TEXT NOT NULL,
  interval INTEGER NOT NULL, due INTEGER NOT NULL, reviews INTEGER NOT NULL,
  misses INTEGER NOT NULL, rating TEXT NOT NULL, PRIMARY KEY (learner,id)
);
INSERT INTO learner_forms SELECT 'camden', r.* FROM conjugation_reviews r;
DROP TABLE conjugation_reviews;
ALTER TABLE learner_forms RENAME TO conjugation_reviews;
