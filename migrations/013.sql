CREATE TABLE card_chat (
  learner TEXT NOT NULL REFERENCES user(id),
  request_id TEXT NOT NULL,
  message TEXT NOT NULL,
  added TEXT NOT NULL,
  PRIMARY KEY (learner, request_id)
);
