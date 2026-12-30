#include "main.cpp"
#include "lab.h"

CHECK("target() and is_heating() can be called on a const Thermostat") {
  EXPECT(COMPILES(const Thermostat&, it.target()),
         "target() must be a const member function: add const after its parameter list.");
  EXPECT(COMPILES(const Thermostat&, it.is_heating(20.0)),
         "is_heating() must be a const member function: it only reads.");
  Thermostat t("Hall", 21.5);
  EXPECT_EQ(t.target(), 21.5);
  EXPECT(t.is_heating(19.0), "A hall at 19.0 with target 21.5 is heating.");
  EXPECT(!t.is_heating(22.0), "A hall at 22.0 with target 21.5 is not heating.");
}

CHECK("room() is const and returns the name without copying it") {
  EXPECT(COMPILES(const Thermostat&, it.room()), "room() must be a const member function.");
  EXPECT((std::is_same_v<decltype(std::declval<Thermostat&>().room()), const std::string&>),
         "room() must return const std::string&, a reference to the member, not a copy.");
  Thermostat t("The conference room on the second floor", 20.0);
  int before = lab_alloc_count();
  std::size_t length = t.room().size();
  int made = lab_alloc_count() - before;
  EXPECT_EQ(length, std::size_t{39});
  EXPECT_EQ(made, 0, "allocations made by t.room(): returning a std::string by value copies the name");
}

CHECK("set_target() changes the object, so it is not const") {
  EXPECT(!COMPILES(const Thermostat&, it.set_target(1.0)),
         "set_target() must not be callable on a const Thermostat: it changes the object.");
  Thermostat t("Lab", 18.0);
  t.set_target(19.5);
  EXPECT_EQ(t.target(), 19.5);
}

CHECK("warmest_target finds the highest target") {
  const std::vector<Thermostat> all{{"Hall", 19.0}, {"Lab", 23.5}, {"Office", 21.0}};
  EXPECT_EQ(warmest_target(all), 23.5);
  EXPECT_EQ(warmest_target({}), 0.0, "warmest_target of no thermostats");
}
