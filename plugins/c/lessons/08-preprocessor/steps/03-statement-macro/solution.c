#define SWAP_INT(a, b)                                                                           \
  do {                                                                                           \
    int swap_tmp = (a);                                                                          \
    (a) = (b);                                                                                   \
    (b) = swap_tmp;                                                                              \
  } while (0)

#define ARRAY_LEN(a) (sizeof(a) / sizeof((a)[0]))
