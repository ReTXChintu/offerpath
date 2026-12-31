#include "main.cpp"
#include "lab.h"

static const char* const LABEL = "the large meeting room on the first floor";

CHECK("Shape has a virtual destructor") {
  EXPECT(std::has_virtual_destructor_v<Shape>,
         "Shape is deleted through a pointer to Shape, so its destructor must be virtual: virtual ~Shape() = default;");
}

CHECK("area() through a Shape pointer is the rectangle's area") {
  std::unique_ptr<Shape> shape = make_rectangle(LABEL, 3, 4);
  EXPECT_EQ(shape->area(), 12.0, "shape->area() for a 3 by 4 rectangle. If it is 0, Rectangle::area does not override Shape::area: compare their signatures, const included");
  const Shape& ref = *shape;
  EXPECT_EQ(ref.area(), 12.0);
}

CHECK("name() through a Shape pointer is the rectangle's name") {
  std::unique_ptr<Shape> shape = make_rectangle("A", 1, 1);
  EXPECT_EQ(shape->name(), std::string("rectangle A"));
  Shape plain;
  EXPECT_EQ(plain.name(), std::string("shape"));
  EXPECT_EQ(plain.area(), 0.0);
}

CHECK("Deleting a rectangle through a Shape pointer destroys all of it") {
  {
    std::unique_ptr<Shape> shape = make_rectangle(LABEL, 2, 2);
    EXPECT_EQ(shape->name(), std::string("rectangle ") + LABEL);
  }
  EXPECT_ALL_FREED("After the unique_ptr<Shape> is destroyed, the rectangle's label must be freed too. Without a virtual destructor only the Shape part is destroyed.");
}
