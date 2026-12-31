#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Shape {
  virtual ~Shape() = default;
  virtual double area() const = 0;
};

struct Circle : Shape {
  explicit Circle(double r) : r(r) {}
  double area() const override { return 3.141592653589793 * r * r; }
  double r;
};

struct Rect : Shape {
  Rect(double w, double h) : w(w), h(h) {}
  double area() const override { return w * h; }
  double w, h;
};

// A new shape, or nullptr for an unknown kind. The caller owns it.
std::unique_ptr<Shape> make_shape(const std::string& kind, double a, double b) {
  if (kind == "circle") return std::make_unique<Circle>(a);
  if (kind == "rect") return std::make_unique<Rect>(a, b);
  return nullptr;
}

class Scene {
 public:
  // Takes ownership of the shape.
  void add(std::unique_ptr<Shape> shape) {
    if (shape) shapes_.push_back(std::move(shape));
  }

  std::size_t size() const { return shapes_.size(); }

  double total_area() const {
    double total = 0;
    for (const auto& shape : shapes_) total += shape->area();
    return total;
  }

 private:
  std::vector<std::unique_ptr<Shape>> shapes_;
};
