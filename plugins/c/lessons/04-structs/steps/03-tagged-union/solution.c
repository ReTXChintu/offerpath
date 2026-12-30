#define PI 3.141592653589793

typedef enum { SHAPE_CIRCLE, SHAPE_RECT, SHAPE_TRIANGLE } ShapeKind;

typedef struct {
  ShapeKind kind;
  union {
    struct { double r; } circle;
    struct { double w, h; } rect;
    struct { double base, height; } triangle;
  } as;
} Shape;

double shape_area(const Shape *s) {
  switch (s->kind) {
    case SHAPE_CIRCLE:
      return PI * s->as.circle.r * s->as.circle.r;
    case SHAPE_RECT:
      return s->as.rect.w * s->as.rect.h;
    case SHAPE_TRIANGLE:
      return s->as.triangle.base * s->as.triangle.height / 2;
    default:
      return -1.0;
  }
}
