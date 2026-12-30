#include "main.cpp"
#include "lab.h"

CHECK("describe keeps the animal's real type") {
  Dog rex("Rex");
  Cat tom("Tom");
  Animal thing("Thing");
  EXPECT_EQ(describe(rex), std::string("Rex says Woof"), "describe(rex) for a Dog. \"...\" means the Dog was sliced to an Animal: take the parameter by const reference");
  EXPECT_EQ(describe(tom), std::string("Tom says Meow"));
  EXPECT_EQ(describe(thing), std::string("Thing says ..."));
}

CHECK("describe does not copy the animal") {
  Dog dog("A dog with a name that is far too long for the small buffer");
  int before = lab_alloc_count();
  std::size_t length = describe(dog).size();
  int made = lab_alloc_count() - before;
  EXPECT(length > 60, "The description must contain the name.");
  EXPECT(made <= 3, "describe(dog) must not copy the animal (its name alone costs an allocation). Take the parameter by const reference.");
}

CHECK("make_zoo returns owning pointers, so each animal keeps its type") {
  EXPECT((std::is_same_v<decltype(make_zoo()), std::vector<std::unique_ptr<Animal>>>),
         "make_zoo must return std::vector<std::unique_ptr<Animal>>: a vector<Animal> stores sliced copies.");
  auto zoo = make_zoo();
  EXPECT_EQ(zoo.size(), std::size_t{3});
}

CHECK("chorus: every animal makes its own sound") {
  EXPECT_EQ(chorus(make_zoo()), std::string("Rex says Woof, Tom says Meow, Fido says Woof"));
}

CHECK("The zoo frees its animals") {
  {
    auto zoo = make_zoo();
    std::string all = chorus(zoo);
  }
  EXPECT_ALL_FREED();
}
