#include <stddef.h>
#include <stdlib.h>

typedef struct Node {
  int value;
  struct Node *next;
} Node;

/* Adds a node in front; returns the new head (the old head when memory can't be had). */
Node *list_push_front(Node *head, int value) {
  Node *n = malloc(sizeof *n);
  if (!n) return head;
  n->value = value;
  n->next = head;
  return n;
}

size_t list_length(const Node *head) {
  size_t count = 0;
  for (const Node *n = head; n; n = n->next) count++;
  return count;
}

Node *list_reverse(Node *head) {
  Node *prev = NULL;
  Node *cur = head;
  while (cur) {
    Node *next = cur->next;
    cur->next = prev;
    prev = cur;
    cur = next;
  }
  return prev;
}

void list_free(Node *head) {
  Node *n = head;
  while (n) {
    Node *next = n->next;
    free(n);
    n = next;
  }
}
