// ==== file: counter.h ====
/* The counter module: hands out ticket numbers. */
#ifndef COUNTER_H
#define COUNTER_H

typedef struct {
  int id;
} Ticket;

/* How many tickets were handed out. Other files read it. */
extern int counter_total;

/* The next ticket; ids start at 1 and stop growing at 1000. */
Ticket counter_next(void);

#endif

// ==== file: counter.c ====
#include "counter.h"

int counter_total = 0;

static int clamp(int value, int lo, int hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

Ticket counter_next(void) {
  counter_total = clamp(counter_total + 1, 0, 1000);
  Ticket ticket = {counter_total};
  return ticket;
}
