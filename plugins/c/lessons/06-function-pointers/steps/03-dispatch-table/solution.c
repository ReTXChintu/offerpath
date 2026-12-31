#include <stdbool.h>
#include <stddef.h>

typedef int (*BinaryOp)(int, int);

typedef struct {
  char symbol;
  BinaryOp run;
} Op;

static int add(int a, int b) { return a + b; }
static int subtract(int a, int b) { return a - b; }
static int multiply(int a, int b) { return a * b; }
static int divide(int a, int b) { return a / b; }
static int remainder_of(int a, int b) { return a % b; }

static const Op OPS[] = {
  {'+', add},
  {'-', subtract},
  {'*', multiply},
  {'/', divide},
  {'%', remainder_of},
};
#define OP_COUNT (sizeof OPS / sizeof OPS[0])

bool calc(char symbol, int a, int b, int *out) {
  for (size_t i = 0; i < OP_COUNT; i++) {
    if (OPS[i].symbol == symbol) {
      if (b == 0 && (symbol == '/' || symbol == '%')) return false;
      *out = OPS[i].run(a, b);
      return true;
    }
  }
  return false;
}
