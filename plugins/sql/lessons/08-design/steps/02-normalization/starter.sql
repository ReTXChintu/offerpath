CREATE TABLE students (
  id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE
);
-- TODO: courses, enrollments, and the INSERT ... SELECT statements
