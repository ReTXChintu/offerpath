#include <stddef.h>
#include <stdio.h>

static const char *suffix_for(int n) {
  int last_two = n % 100;
  if (last_two >= 11 && last_two <= 13) return "th";
  switch (n % 10) {
    case 1: return "st";
    case 2: return "nd";
    case 3: return "rd";
    default: return "th";
  }
}

char *ordinal(int n, char *buf, size_t cap) {
  int len = snprintf(buf, cap, "%d%s", n, suffix_for(n));
  if (len < 0 || (size_t)len >= cap) return NULL;
  return buf;
}
