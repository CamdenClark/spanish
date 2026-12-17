CREATE TABLE IF NOT EXISTS tutor (id INTEGER PRIMARY KEY, assessment TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY, spanish TEXT UNIQUE NOT NULL, english TEXT NOT NULL,
  example TEXT NOT NULL, translation TEXT NOT NULL,
  due INTEGER DEFAULT 0, interval INTEGER DEFAULT 0, reviews INTEGER DEFAULT 0,
  misses INTEGER DEFAULT 0, rating TEXT
);
INSERT OR IGNORE INTO cards(id, spanish, english, example, translation) VALUES
('coffee','el café','coffee','Quiero un café, por favor.','I want a coffee, please.'),
('bread','el pan','bread','El pan está caliente.','The bread is warm.'),
('water','el agua','water','Bebo agua.','I drink water.'),
('apple','la manzana','apple','Como una manzana.','I eat an apple.'),
('milk','la leche','milk','¿Quieres leche?','Do you want milk?'),
('house','la casa','house','Mi casa es pequeña.','My house is small.'),
('door','la puerta','door','Abre la puerta.','Open the door.'),
('book','el libro','book','Leo un libro.','I read a book.'),
('cat','el gato','cat','El gato duerme.','The cat sleeps.'),
('dog','el perro','dog','Mi perro corre.','My dog runs.'),
('hello','hola','hello','¡Hola! ¿Cómo estás?','Hello! How are you?'),
('thanks','gracias','thank you','Gracias por venir.','Thank you for coming.'),
('please','por favor','please','Una mesa, por favor.','A table, please.'),
('today','hoy','today','Hoy es lunes.','Today is Monday.'),
('tomorrow','mañana','tomorrow','Hasta mañana.','See you tomorrow.');
