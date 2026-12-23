INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt)
  VALUES ('aaron','Aaron','aaron@palabra.invalid',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);

CREATE TABLE learner_invite (
  learner TEXT PRIMARY KEY REFERENCES user(id),
  digest BLOB NOT NULL,
  expires INTEGER NOT NULL
);
