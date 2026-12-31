#include <stddef.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  char *name;
  int *scores;
  size_t count;
} Student;

/* Deep copies: the student owns its own name and scores. */
Student *student_new(const char *name, const int *scores, size_t count) {
  Student *s = malloc(sizeof *s);
  if (!s) return NULL;
  s->name = malloc(strlen(name) + 1);
  s->scores = malloc((count ? count : 1) * sizeof *s->scores);
  if (!s->name || !s->scores) {
    free(s->name);
    free(s->scores);
    free(s);
    return NULL;
  }
  strcpy(s->name, name);
  memcpy(s->scores, scores, count * sizeof *s->scores);
  s->count = count;
  return s;
}

void student_free(Student *s) {
  if (!s) return;
  free(s->name);
  free(s->scores);
  free(s);
}
