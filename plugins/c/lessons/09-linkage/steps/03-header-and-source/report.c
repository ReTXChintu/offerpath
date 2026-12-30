/* Another file of the program. It uses the counter module through its header. */
#include "report.h"

/* A private helper. It has the same name as a helper in counter.c, and that is fine: both are static. */
static int clamp(int value, int lo, int hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

int report_percent(int max) {
  if (max <= 0) return 0;
  return clamp(counter_total * 100 / max, 0, 100);
}
