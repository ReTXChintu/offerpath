#include "main.c"
#include "lab.h"

/* Shapes are built in memory full of other bytes, as a real program's memory is. */
static Shape *blank(void) {
  Shape *s = malloc(sizeof *s);
  memset(s, 0x7F, sizeof *s);
  return s;
}

CHECK("A rectangle of 3 by 4 has area 12") {
  Shape *s = blank();
  s->kind = SHAPE_RECT;
  s->as.rect.w = 3;
  s->as.rect.h = 4;
  double area = shape_area(s);
  free(s);
  EXPECT_DBL(area, 12.0);
}

CHECK("A circle of radius 2 has area 4 * PI") {
  Shape *s = blank();
  s->kind = SHAPE_CIRCLE;
  s->as.circle.r = 2;
  double area = shape_area(s);
  free(s);
  EXPECT_DBL(area, 4 * 3.141592653589793, "The area of a circle with r = 2. Only the circle member was written: read that one.");
}

CHECK("A triangle with base 6 and height 5 has area 15") {
  Shape *s = blank();
  s->kind = SHAPE_TRIANGLE;
  s->as.triangle.base = 6;
  s->as.triangle.height = 5;
  double area = shape_area(s);
  free(s);
  EXPECT_DBL(area, 15.0);
}

CHECK("An unknown tag gives -1") {
  Shape *s = blank();
  s->kind = (ShapeKind)42;
  double area = shape_area(s);
  free(s);
  EXPECT_DBL(area, -1.0);
}

CHECK("The union is as big as its largest member, not the sum") {
  EXPECT_UINT(sizeof(((Shape *)0)->as), 16, "sizeof the union inside Shape (two doubles)");
}
