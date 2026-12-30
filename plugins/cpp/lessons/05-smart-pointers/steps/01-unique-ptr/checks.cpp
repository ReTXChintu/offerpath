#include "main.cpp"
#include "lab.h"

CHECK("make_shape returns a std::unique_ptr<Shape>") {
  EXPECT((std::is_same_v<decltype(make_shape("circle", 1, 0)), std::unique_ptr<Shape>>),
         "make_shape must return std::unique_ptr<Shape>, so that the caller owns the shape by type and can't forget to delete it.");
}

CHECK("make_shape builds circles and rectangles, and nothing for an unknown kind") {
  auto circle = make_shape("circle", 2, 0);
  auto rect = make_shape("rect", 3, 4);
  auto unknown = make_shape("hexagon", 1, 1);
  EXPECT(circle != nullptr, "make_shape(\"circle\", 2, 0) must not be null.");
  EXPECT(rect != nullptr, "make_shape(\"rect\", 3, 4) must not be null.");
  EXPECT(unknown == nullptr, "make_shape(\"hexagon\", ...) must be null: the kind is unknown.");
  EXPECT_EQ(circle->area(), 4 * 3.141592653589793);
  EXPECT_EQ(rect->area(), 12.0);
}

CHECK("A shape that is made and dropped is deleted") {
  {
    auto shape = make_shape("rect", 2, 2);
    EXPECT(shape != nullptr);
  }
  EXPECT_ALL_FREED("A shape that goes out of scope must be deleted: a unique_ptr does that by itself.");
}

CHECK("The scene takes ownership: the caller's pointer is empty afterwards") {
  Scene scene;
  auto shape = make_shape("circle", 1, 0);
  scene.add(std::move(shape));
  EXPECT(shape == nullptr, "After scene.add(std::move(shape)) the caller's pointer must be null: ownership has moved into the scene.");
  scene.add(make_shape("rect", 2, 5));
  scene.add(make_shape("nonsense", 0, 0));
  EXPECT_EQ(scene.size(), std::size_t{2}, "scene.size() after adding a circle, a rect and a null shape");
  EXPECT_EQ(scene.total_area(), 3.141592653589793 + 10.0);
}

CHECK("Destroying the scene deletes its shapes") {
  {
    Scene scene;
    for (int i = 1; i <= 20; i++) scene.add(make_shape(i % 2 ? "circle" : "rect", i, i));
    EXPECT_EQ(scene.size(), std::size_t{20});
  }
  EXPECT_ALL_FREED("After the scene is destroyed, all 20 shapes must be deleted.");
}
