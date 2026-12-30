#include <stddef.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
  char name[16];
  int score;
} Player;

int by_score(const void *a, const void *b) {
  const Player *x = a, *y = b;
  if (x->score != y->score) return (x->score < y->score) - (x->score > y->score);
  return strcmp(x->name, y->name);
}

void sort_players(Player *players, size_t n) {
  qsort(players, n, sizeof players[0], by_score);
}
