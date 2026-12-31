#include "main.c"
#include "lab.h"

CHECK("shout(\"hi\") is \"HI!\"") {
  char *out = shout("hi");
  EXPECT_NOT_NULL(out);
  EXPECT_STR(out, "HI!");
  free(out);
}

CHECK("Mixed case and other chars") {
  char *out = shout("Ship it, now");
  EXPECT_NOT_NULL(out);
  EXPECT_STR(out, "SHIP IT, NOW!");
  free(out);
}

CHECK("An empty string becomes \"!\"") {
  char *out = shout("");
  EXPECT_NOT_NULL(out);
  EXPECT_STR(out, "!");
  free(out);
}

CHECK("After the caller frees the result, nothing is left allocated") {
  for (int i = 0; i < 50; i++) {
    char *out = shout("again and again");
    free(out);
  }
  EXPECT_ALL_FREED("50 calls of shout, each result freed by the caller: the function must not keep any block of its own.");
}
