#include <stdbool.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>

typedef struct Entry {
  char *key;
  int value;
  struct Entry *next;
} Entry;

typedef struct {
  Entry **buckets;
  size_t bucket_count;
  size_t len;
} Map;

/* djb2: simple and good enough for short text keys. */
static size_t hash(const char *s) {
  size_t h = 5381;
  while (*s) h = h * 33 + (unsigned char)*s++;
  return h;
}

Map *map_new(size_t bucket_count) {
  Map *m = malloc(sizeof *m);
  if (!m) return NULL;
  m->buckets = calloc(bucket_count, sizeof *m->buckets);
  if (!m->buckets) {
    free(m);
    return NULL;
  }
  m->bucket_count = bucket_count;
  m->len = 0;
  return m;
}

size_t map_len(const Map *m) { return m->len; }

static Entry *find(const Map *m, const char *key) {
  for (Entry *e = m->buckets[hash(key) % m->bucket_count]; e; e = e->next) {
    if (strcmp(e->key, key) == 0) return e;
  }
  return NULL;
}

bool map_put(Map *m, const char *key, int value) {
  Entry *e = find(m, key);
  if (e) {
    e->value = value;
    return true;
  }
  e = malloc(sizeof *e);
  if (!e) return false;
  e->key = malloc(strlen(key) + 1);
  if (!e->key) {
    free(e);
    return false;
  }
  strcpy(e->key, key);
  e->value = value;
  size_t b = hash(key) % m->bucket_count;
  e->next = m->buckets[b];
  m->buckets[b] = e;
  m->len++;
  return true;
}

bool map_get(const Map *m, const char *key, int *out) {
  Entry *e = find(m, key);
  if (!e) return false;
  *out = e->value;
  return true;
}

bool map_remove(Map *m, const char *key) {
  Entry **link = &m->buckets[hash(key) % m->bucket_count];
  for (; *link; link = &(*link)->next) {
    Entry *e = *link;
    if (strcmp(e->key, key) == 0) {
      *link = e->next;
      free(e->key);
      free(e);
      m->len--;
      return true;
    }
  }
  return false;
}

void map_free(Map *m) {
  if (!m) return;
  for (size_t b = 0; b < m->bucket_count; b++) {
    Entry *e = m->buckets[b];
    while (e) {
      Entry *next = e->next;
      free(e->key);
      free(e);
      e = next;
    }
  }
  free(m->buckets);
  free(m);
}
