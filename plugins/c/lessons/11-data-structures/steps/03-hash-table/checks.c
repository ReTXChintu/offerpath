#include "main.c"
#include "lab.h"

CHECK("put, then get with the same text from another buffer") {
  Map *m = map_new(16);
  EXPECT_NOT_NULL(m);
  map_put(m, "apple", 3);
  map_put(m, "pear", 7);
  char asked[16];
  snprintf(asked, sizeof asked, "%s%s", "app", "le"); /* the same text at another address */
  int value = 0;
  bool found = map_get(m, asked, &value);
  size_t len = map_len(m);
  map_free(m);
  EXPECT(found, "map_get must find \"apple\" when asked with an equal string from a different buffer. Keys are equal when their text is equal, not their address.");
  EXPECT_INT(value, 3);
  EXPECT_UINT(len, 2);
}

CHECK("The map keeps its own copy of each key") {
  Map *m = map_new(16);
  char key[16] = "first";
  map_put(m, key, 1);
  strcpy(key, "second"); /* the caller reuses its buffer */
  map_put(m, key, 2);
  int a = 0, b = 0;
  bool has_first = map_get(m, "first", &a);
  bool has_second = map_get(m, "second", &b);
  size_t len = map_len(m);
  map_free(m);
  EXPECT(has_first, "After the caller reused its buffer, \"first\" must still be in the map: the map must copy the key, not keep the caller's pointer.");
  EXPECT(has_second, "\"second\" must be in the map too.");
  EXPECT_INT(a, 1);
  EXPECT_INT(b, 2);
  EXPECT_UINT(len, 2);
}

CHECK("Putting an existing key updates it") {
  Map *m = map_new(8);
  char again[8] = "k";
  map_put(m, "k", 1);
  map_put(m, again, 2);
  int value = 0;
  map_get(m, "k", &value);
  size_t len = map_len(m);
  map_free(m);
  EXPECT_UINT(len, 1, "map_len after putting the key \"k\" twice");
  EXPECT_INT(value, 2, "the value of \"k\" after the second put");
}

CHECK("Many keys in few buckets: collisions are chained") {
  Map *m = map_new(4);
  char key[16];
  for (int i = 0; i < 200; i++) {
    snprintf(key, sizeof key, "key-%d", i);
    map_put(m, key, i * 2);
  }
  int wrong = -1;
  for (int i = 0; i < 200 && wrong < 0; i++) {
    int value = -1;
    snprintf(key, sizeof key, "key-%d", i);
    if (!map_get(m, key, &value) || value != i * 2) wrong = i;
  }
  size_t len = map_len(m);
  int missing = 0;
  bool found = map_get(m, "key-200", &missing);
  map_free(m);
  EXPECT_UINT(len, 200, "map_len after putting 200 different keys");
  EXPECT_INT(wrong, -1, "the first key whose value is missing or wrong (-1 means none)");
  EXPECT(!found, "A key that was never put must not be found.");
}

CHECK("map_remove takes one entry out and frees it") {
  Map *m = map_new(2);
  map_put(m, "a", 1);
  map_put(m, "b", 2);
  map_put(m, "c", 3);
  char key[4] = "b";
  bool removed = map_remove(m, key);
  bool again = map_remove(m, key);
  int value = 0;
  bool has_b = map_get(m, "b", &value);
  bool has_a = map_get(m, "a", &value);
  bool has_c = map_get(m, "c", &value);
  size_t len = map_len(m);
  map_free(m);
  EXPECT(removed, "map_remove must return true for a key that is there.");
  EXPECT(!again, "Removing the same key again must return false.");
  EXPECT(!has_b, "\"b\" must be gone after map_remove.");
  EXPECT(has_a && has_c, "The other keys must still be there.");
  EXPECT_UINT(len, 2);
}

CHECK("map_free frees the entries, the keys and the buckets") {
  Map *m = map_new(8);
  char key[16];
  for (int i = 0; i < 30; i++) {
    snprintf(key, sizeof key, "k%d", i);
    map_put(m, key, i);
  }
  map_remove(m, "k3");
  map_free(m);
  EXPECT_ALL_FREED("After map_free nothing the map allocated is left: free each entry's key copy as well as the entry.");
}
