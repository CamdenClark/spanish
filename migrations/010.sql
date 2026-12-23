-- Keep chapter membership when the learner changes the Spanish cue.
ALTER TABLE cards ADD COLUMN chapter_key TEXT;
ALTER TABLE cards ADD COLUMN edited_cue INTEGER NOT NULL DEFAULT 0;
UPDATE cards SET chapter_key=spanish WHERE spanish IN (SELECT spanish FROM chapters);
