#include "main.c"
#include "lab.h"

CHECK("student_new copies the name and the scores") {
  char name[] = "Asha";
  int scores[] = {90, 85, 77};
  Student *s = student_new(name, scores, 3);
  EXPECT_NOT_NULL(s);
  name[0] = 'X';
  scores[0] = 0;
  EXPECT_STR(s->name, "Asha", "The student keeps its own copy of the name");
  EXPECT_INT(s->scores[0], 90, "The student keeps its own copy of the scores");
  EXPECT_UINT(s->count, 3);
  student_free(s);
}

CHECK("student_free frees all three blocks, in a safe order") {
  int scores[] = {1, 2};
  Student *s = student_new("Ravi", scores, 2);
  EXPECT_NOT_NULL(s);
  student_free(s);
  EXPECT_ALL_FREED("After student_free, the struct, the name and the scores are all freed.");
}

CHECK("student_free(NULL) does nothing") {
  student_free(NULL);
  EXPECT_ALL_FREED();
}

CHECK("Many students, no leak") {
  int scores[] = {5, 6, 7, 8};
  for (int i = 0; i < 100; i++) {
    Student *s = student_new("Someone with a longer name", scores, 4);
    student_free(s);
  }
  EXPECT_ALL_FREED();
}
