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
  static char text[16];
  snprintf(text, sizeof text, "%d%s", n, suffix_for(n));
  return text;
}
