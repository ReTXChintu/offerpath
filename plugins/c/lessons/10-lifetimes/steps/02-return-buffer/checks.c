#include "main.c"
#include "lab.h"

/* What any other function call does to the stack memory a returned function left behind. */
static void use_the_stack(void) {
  volatile char noise[512];
  for (size_t i = 0; i < sizeof noise; i++) noise[i] = '#';
}

CHECK("make_label returns heap memory, not its own local array") {
  char *label = make_label("job", 7);
  use_the_stack();
  EXPECT_NOT_NULL(label);
  EXPECT(lab_is_heap(label), "make_label returned a pointer into the stack: its local array is gone as soon as the function returns. Allocate the result with malloc.");
  EXPECT_STR(label, "job-7");
  free(label);
}

CHECK("The block is exactly as big as the text needs") {
  char *label = make_label("invoice", 2025);
  use_the_stack();
  EXPECT_NOT_NULL(label);
  EXPECT(lab_is_heap(label), "The result must come from malloc.");
  long size = lab_block_size(label);
  EXPECT_STR(label, "invoice-2025");
  free(label);
  EXPECT_INT(size, 13, "the size of the block for \"invoice-2025\": 12 chars and the terminator");
}

CHECK("A name longer than any fixed buffer") {
  char name[201];
  memset(name, 'x', 200);
  name[200] = '\0';
  char *label = make_label(name, -3);
  use_the_stack();
  EXPECT_NOT_NULL(label);
  EXPECT(lab_is_heap(label), "The result must come from malloc.");
  size_t len = strlen(label);
  int tail = strcmp(label + 200, "--3") == 0;
  free(label);
  EXPECT_UINT(len, 203, "the length of the label for a 200-char name and n = -3");
  EXPECT(tail, "The label must end with \"--3\" (a dash, then -3).");
}

CHECK("Two labels are two separate blocks") {
  char *a = make_label("a", 1);
  char *b = make_label("b", 2);
  use_the_stack();
  EXPECT(a && b && lab_is_heap(a) && lab_is_heap(b), "Both results must come from malloc.");
  EXPECT(a != b, "Two calls must return two different blocks.");
  EXPECT_STR(a, "a-1");
  EXPECT_STR(b, "b-2");
  free(a);
  free(b);
}
