#include "main.c"
#include "lab.h"

/* 1 -> 2 -> ... -> n */
static Node *up_to(int n) {
  Node *head = NULL;
  for (int i = n; i >= 1; i--) head = list_push_front(head, i);
  return head;
}

/* The values as text, "1 2 3"; stops after 50 nodes so a cycle can't hang the check. */
static const char *show(const Node *head, char *out, size_t cap) {
  size_t used = 0;
  int count = 0;
  out[0] = '\0';
  for (const Node *n = head; n && count < 50; n = n->next, count++)
    used += (size_t)snprintf(out + used, cap - used, used ? " %d" : "%d", n->value);
  return out;
}

/* Frees with a loop of its own, so these checks don't depend on list_free. */
static void release(Node *head) {
  int guard = 0;
  while (head && guard++ < 1000) {
    Node *next = head->next;
    free(head);
    head = next;
  }
}

CHECK("list_reverse turns 1 2 3 4 5 into 5 4 3 2 1") {
  char text[256];
  Node *head = list_reverse(up_to(5));
  show(head, text, sizeof text);
  size_t length = list_length(head);
  release(head);
  EXPECT_STR(text, "5 4 3 2 1", "The values from the new head on, after reversing 1 2 3 4 5");
  EXPECT_UINT(length, 5, "the length after reversing a list of 5");
}

CHECK("list_reverse of one node, and of an empty list") {
  char text[64];
  Node *one = list_reverse(up_to(1));
  show(one, text, sizeof text);
  release(one);
  EXPECT_STR(text, "1", "A list of one node reversed is the same node");
  EXPECT_NULL(list_reverse(NULL), "Reversing an empty list (NULL) gives NULL");
}

CHECK("list_reverse does not allocate, and reversing twice restores the list") {
  char text[256];
  Node *head = up_to(4);
  int before = lab_alloc_count();
  head = list_reverse(list_reverse(head));
  int made = lab_alloc_count() - before;
  show(head, text, sizeof text);
  release(head);
  EXPECT_INT(made, 0, "allocations made by list_reverse: it must turn the arrows around in place");
  EXPECT_STR(text, "1 2 3 4", "The values after reversing 1 2 3 4 twice");
}

CHECK("list_free frees every node") {
  Node *head = up_to(100);
  list_free(head);
  EXPECT_ALL_FREED("After list_free, all 100 nodes are freed.");
}

CHECK("list_free(NULL) does nothing") {
  list_free(NULL);
  EXPECT_ALL_FREED();
}
