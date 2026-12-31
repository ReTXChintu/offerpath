#include "main.c"
#include "lab.h"
#include <limits.h>

static const char *order(const Player *p, size_t n, char *out, size_t cap) {
  out[0] = '\0';
  for (size_t i = 0; i < n; i++) {
    if (i) strncat(out, " ", cap - strlen(out) - 1);
    strncat(out, p[i].name, cap - strlen(out) - 1);
  }
  return out;
}

CHECK("by_score: the higher score comes first") {
  Player a = {"Asha", 50}, b = {"Ravi", 70};
  EXPECT(by_score(&a, &b) > 0, "by_score(Asha 50, Ravi 70) must be positive: Ravi comes first.");
  EXPECT(by_score(&b, &a) < 0, "by_score(Ravi 70, Asha 50) must be negative: Ravi comes first.");
  EXPECT_INT(by_score(&a, &a), 0, "by_score of a player with itself");
}

CHECK("by_score: equal scores go by name, A to Z") {
  Player a = {"Meera", 60}, b = {"Kiran", 60};
  EXPECT(by_score(&a, &b) > 0, "Same score: Kiran comes before Meera, so by_score(Meera, Kiran) is positive.");
  EXPECT(by_score(&b, &a) < 0, "Same score: by_score(Kiran, Meera) is negative.");
}

CHECK("by_score works for scores far apart, with no overflow") {
  Player top = {"Top", INT_MAX}, low = {"Low", -5}, bottom = {"Bottom", INT_MIN};
  EXPECT(by_score(&top, &low) < 0, "INT_MAX comes before -5.");
  EXPECT(by_score(&low, &top) > 0, "-5 comes after INT_MAX.");
  EXPECT(by_score(&bottom, &low) > 0, "INT_MIN comes after -5.");
}

CHECK("sort_players sorts by score, then by name") {
  Player p[] = {{"Dev", 40}, {"Asha", 90}, {"Zoya", 70}, {"Kiran", 70}, {"Ravi", 10}, {"Bela", 70}};
  char got[128];
  sort_players(p, 6);
  EXPECT_STR(order(p, 6, got, sizeof got), "Asha Bela Kiran Zoya Dev Ravi");
  EXPECT_INT(p[0].score, 90);
  EXPECT_INT(p[5].score, 10);
}

CHECK("sort_players with one player and with none") {
  Player one[] = {{"Solo", 1}};
  sort_players(one, 1);
  EXPECT_STR(one[0].name, "Solo");
  sort_players(one, 0);
  EXPECT_STR(one[0].name, "Solo");
}
