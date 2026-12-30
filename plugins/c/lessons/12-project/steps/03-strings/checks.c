#include "main.c"
#include "lab.h"

static int in_arena(const Arena *a, const void *p) {
  const unsigned char *at = p;
  return at >= a->base && at < a->base + a->cap;
}

CHECK("arena_strdup copies the text into the arena") {
  Arena a;
  arena_init(&a, 128);
  char text[] = "hello";
  int before = lab_alloc_count();
  char *copy = arena_strdup(&a, text);
  int made = lab_alloc_count() - before;
  EXPECT_NOT_NULL(copy);
  int inside = in_arena(&a, copy);
  text[0] = 'J';
  int same = strcmp(copy, "hello") == 0;
  size_t used = a.used;
  arena_destroy(&a);
  EXPECT_INT(made, 0, "malloc calls made by arena_strdup: the copy must come from the arena");
  EXPECT(inside, "The copy must live inside the arena's block.");
  EXPECT(same, "The copy must hold \"hello\" and be independent of the original.");
  EXPECT_UINT(used, 6, "a.used after arena_strdup(\"hello\"): 5 chars and the terminator, no padding");
}

CHECK("arena_strdup returns NULL when the text does not fit") {
  Arena a;
  arena_init(&a, 4);
  char *copy = arena_strdup(&a, "hello");
  size_t used = a.used;
  arena_destroy(&a);
  EXPECT_NULL(copy, "\"hello\" needs 6 bytes; the arena has 4");
  EXPECT_UINT(used, 0);
}

CHECK("split_words splits at spaces") {
  Arena a;
  arena_init(&a, 1024);
  size_t count = 0;
  char **words = split_words(&a, "ship it on friday", &count);
  EXPECT_NOT_NULL(words);
  EXPECT_UINT(count, 4);
  char joined[64];
  snprintf(joined, sizeof joined, "%s|%s|%s|%s", words[0], words[1], words[2], words[3]);
  arena_destroy(&a);
  EXPECT_STR(joined, "ship|it|on|friday");
}

CHECK("Extra spaces at the start, in the middle and at the end are skipped") {
  Arena a;
  arena_init(&a, 1024);
  size_t count = 0;
  char **words = split_words(&a, "   two   words  ", &count);
  EXPECT_NOT_NULL(words);
  EXPECT_UINT(count, 2);
  char joined[64];
  snprintf(joined, sizeof joined, "%s|%s", words[0], words[1]);
  size_t none = 99;
  char **empty = split_words(&a, "    ", &none);
  arena_destroy(&a);
  EXPECT_STR(joined, "two|words");
  EXPECT_NULL(empty, "A text with only spaces has no words: NULL");
  EXPECT_UINT(none, 0, "*count for a text with only spaces");
}

CHECK("Everything lives in the arena: no malloc, and one destroy frees it all") {
  Arena a;
  arena_init(&a, 4096);
  int before = lab_alloc_count();
  size_t count = 0;
  char **words = split_words(&a, "the quick brown fox jumps over the lazy dog", &count);
  int made = lab_alloc_count() - before;
  int inside = words && in_arena(&a, words);
  for (size_t i = 0; inside && i < count; i++) inside = in_arena(&a, words[i]);
  arena_destroy(&a);
  EXPECT_UINT(count, 9);
  EXPECT_INT(made, 0, "malloc calls made by split_words: the array and every word must come from the arena");
  EXPECT(inside, "The array of pointers and every word must be inside the arena's block.");
  EXPECT_ALL_FREED("After arena_destroy nothing is left allocated.");
}

CHECK("A full arena gives NULL, not a crash") {
  Arena a;
  arena_init(&a, 24);
  size_t count = 99;
  char **words = split_words(&a, "these words will never fit in twenty-four bytes", &count);
  arena_destroy(&a);
  EXPECT_NULL(words, "split_words must return NULL when the arena is too small");
  EXPECT_UINT(count, 0, "*count when the arena is too small");
}
