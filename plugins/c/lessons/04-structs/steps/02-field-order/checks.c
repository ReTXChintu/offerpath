#include "main.c"
#include "lab.h"

CHECK("Order still has its five fields, with their types") {
  Order o;
  memset(&o, 0, sizeof o);
  o.side = 'B';
  o.price = 101.25;
  o.filled = true;
  o.quantity = 500000;
  o.venue = 12;
  EXPECT(_Generic(o.price, double : 1, default : 0), "price must stay a double.");
  EXPECT(_Generic(o.quantity, int32_t : 1, default : 0), "quantity must stay an int32_t.");
  EXPECT(_Generic(o.venue, int16_t : 1, default : 0), "venue must stay an int16_t.");
  EXPECT(_Generic(o.side, char : 1, default : 0), "side must stay a char.");
  EXPECT(_Generic(o.filled, bool : 1, default : 0), "filled must stay a bool.");
  EXPECT_DBL(o.price, 101.25);
  EXPECT_INT(o.quantity, 500000);
  EXPECT_INT(o.venue, 12);
  EXPECT_CHAR(o.side, 'B');
}

CHECK("sizeof(Order) is 16: no padding between the fields") {
  EXPECT_UINT(sizeof(Order), 16, "sizeof(Order)");
  EXPECT_UINT(_Alignof(Order), 8, "the alignment of Order (its double decides it)");
}

CHECK("order_same is true for equal orders, whatever the unused bytes hold") {
  /* Two orders with the same fields, in memory that held different bytes before. */
  Order *a = malloc(sizeof *a), *b = malloc(sizeof *b);
  memset(a, 0x00, sizeof *a);
  memset(b, 0xFF, sizeof *b);
  a->side = b->side = 'S';
  a->price = b->price = 99.5;
  a->filled = b->filled = false;
  a->quantity = b->quantity = 10;
  a->venue = b->venue = 3;
  bool same = order_same(a, b);
  free(a);
  free(b);
  EXPECT(same, "Two orders with equal fields must be the same. Compare the fields: a byte comparison also looks at padding and at the bytes a bool does not use.");
}

CHECK("order_same is false when any one field differs") {
  Order a = {0}, b = {0};
  a.side = b.side = 'B';
  a.price = b.price = 10.0;
  a.quantity = b.quantity = 7;
  a.venue = b.venue = 1;
  EXPECT(order_same(&a, &b), "Equal orders are the same.");
  b.price = 10.5;
  EXPECT(!order_same(&a, &b), "A different price is a different order.");
  b.price = 10.0;
  b.quantity = 8;
  EXPECT(!order_same(&a, &b), "A different quantity is a different order.");
  b.quantity = 7;
  b.venue = 2;
  EXPECT(!order_same(&a, &b), "A different venue is a different order.");
  b.venue = 1;
  b.side = 'S';
  EXPECT(!order_same(&a, &b), "A different side is a different order.");
  b.side = 'B';
  b.filled = true;
  EXPECT(!order_same(&a, &b), "A different filled flag is a different order.");
}
