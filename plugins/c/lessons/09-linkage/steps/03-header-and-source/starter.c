// ==== file: counter.h ====
/* The counter module: hands out ticket numbers. */

typedef struct {
  int id;
} Ticket;

/* How many tickets were handed out. Other files read it. */
int counter_total = 0;

int clamp(int value, int lo, int hi);

/* The next ticket; ids start at 1 and stop growing at 1000. */
Ticket counter_next(void);

// ==== file: counter.c ====
#include "counter.h"

int clamp(int value, int lo, int hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

Ticket counter_next(void) {
  counter_total = clamp(counter_total + 1, 0, 1000);
  Ticket ticket = {counter_total};
  return ticket;
}
