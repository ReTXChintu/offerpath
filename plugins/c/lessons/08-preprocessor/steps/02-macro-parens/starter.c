#define SQUARE(x) x * x
#define DOUBLE(x) x + x

#define MAX(a, b) ((a) > (b) ? (a) : (b))

/* Write max_int here: a static inline function that replaces MAX. */
static inline int max_int(int a, int b) {
  return MAX(a++, b);
}
