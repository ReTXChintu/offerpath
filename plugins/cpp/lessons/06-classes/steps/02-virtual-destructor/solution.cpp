#include <memory>
#include <string>
#include <utility>

class Shape {
 public:
  virtual ~Shape() = default;
  virtual double area() const { return 0; }
  virtual std::string name() const { return "shape"; }
};

class Rectangle : public Shape {
 public:
  Rectangle(std::string label, double w, double h) : label_(std::move(label)), w_(w), h_(h) {}

  double area() const override { return w_ * h_; }
  std::string name() const override { return "rectangle " + label_; }

 private:
  std::string label_;
  double w_, h_;
};

std::unique_ptr<Shape> make_rectangle(std::string label, double w, double h) {
  return std::make_unique<Rectangle>(std::move(label), w, h);
}
