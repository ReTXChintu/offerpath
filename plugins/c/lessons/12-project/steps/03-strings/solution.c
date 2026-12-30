#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  unsigned char *base;
  size_t cap;
  size_t used;
} Arena;

#define ALIGN_UP(n, align) (((n) + (align) - 1) & ~((align) - 1))

bool arena_init(Arena *a, size_t cap) {
  a->base = malloc(cap);
  a->cap = a->base ? cap : 0;
  a->used = 0;
  return a->base != NULL;
}

void *arena_alloc_aligned(Arena *a, size_t size, size_t align) {
  size_t start = ALIGN_UP(a->used, align);
  if (start > a->cap || size > a->cap - start) return NULL;
  a->used = start + size;
  return a->base + start;
}

void *arena_alloc(Arena *a, size_t size) {
  return arena_alloc_aligned(a, size, 16);
}

void arena_reset(Arena *a) {
  a->used = 0;
}

void arena_destroy(Arena *a) {
  free(a->base);
  a->base = NULL;
  a->cap = a->used = 0;
}

/* A copy of s in the arena. */
char *arena_strdup(Arena *a, const char *s) {
  size_t n = strlen(s) + 1;
  char *copy = arena_alloc_aligned(a, n, 1);
  if (copy) memcpy(copy, s, n);
  return copy;
}

static size_t count_words(const char *text) {
  size_t count = 0;
  for (const char *p = text; *p;) {
    while (*p == ' ') p++;
    if (!*p) break;
    count++;
    while (*p && *p != ' ') p++;
  }
  return count;
}

/* The words of text, split at spaces. The array and the words live in the arena. */
char **split_words(Arena *a, const char *text, size_t *count) {
  *count = 0;
  size_t n = count_words(text);
  if (n == 0) return NULL;
  char **words = arena_alloc_aligned(a, n * sizeof *words, _Alignof(char *));
  if (!words) return NULL;
  size_t i = 0;
  for (const char *p = text; *p;) {
    while (*p == ' ') p++;
    if (!*p) break;
    const char *start = p;
    while (*p && *p != ' ') p++;
    size_t len = (size_t)(p - start);
    char *word = arena_alloc_aligned(a, len + 1, 1);
    if (!word) return NULL;
    memcpy(word, start, len);
    word[len] = '\0';
    words[i++] = word;
  }
  *count = n;
  return words;
}
