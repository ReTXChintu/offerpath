CREATE TABLE students (
  id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE
);
CREATE TABLE courses (
  id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title   TEXT NOT NULL UNIQUE,
  teacher TEXT NOT NULL
);
CREATE TABLE enrollments (
  student_id INT NOT NULL REFERENCES students(id),
  course_id  INT NOT NULL REFERENCES courses(id),
  PRIMARY KEY (student_id, course_id)
);

INSERT INTO students (name, email)
SELECT DISTINCT student_name, student_email FROM flat_enrollments;

INSERT INTO courses (title, teacher)
SELECT DISTINCT course_title, teacher FROM flat_enrollments;

INSERT INTO enrollments (student_id, course_id)
SELECT s.id, c.id
FROM flat_enrollments f
JOIN students s ON s.email = f.student_email
JOIN courses c  ON c.title = f.course_title;
