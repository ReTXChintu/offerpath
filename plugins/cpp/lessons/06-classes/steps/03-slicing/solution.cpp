#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Animal {
  explicit Animal(std::string name) : name(std::move(name)) {}
  virtual ~Animal() = default;
  virtual std::string sound() const { return "..."; }
  std::string name;
};

struct Dog : Animal {
  using Animal::Animal;
  std::string sound() const override { return "Woof"; }
};

struct Cat : Animal {
  using Animal::Animal;
  std::string sound() const override { return "Meow"; }
};

// "Rex says Woof"
std::string describe(const Animal& animal) {
  return animal.name + " says " + animal.sound();
}

// A dog called Rex, a cat called Tom and a dog called Fido.
std::vector<std::unique_ptr<Animal>> make_zoo() {
  std::vector<std::unique_ptr<Animal>> zoo;
  zoo.push_back(std::make_unique<Dog>("Rex"));
  zoo.push_back(std::make_unique<Cat>("Tom"));
  zoo.push_back(std::make_unique<Dog>("Fido"));
  return zoo;
}

// "Rex says Woof, Tom says Meow, Fido says Woof"
std::string chorus(const std::vector<std::unique_ptr<Animal>>& zoo) {
  std::string all;
  for (const auto& animal : zoo) {
    if (!all.empty()) all += ", ";
    all += describe(*animal);
  }
  return all;
}
