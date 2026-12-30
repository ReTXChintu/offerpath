#include "main.cpp"
#include "lab.h"

#include <list>
#include <string>

// These helpers are templates, so a call that does not compile for a type
// becomes a failed check instead of a compile error.
template <class T>
bool max_is(const T& a, const T& b, const T& want) {
  if constexpr (requires { max_of(a, b); }) return max_of(a, b) == want;
  else return false;
}

template <class T>
bool max_returns_reference(const T& a, const T& b) {
  if constexpr (requires { max_of(a, b); }) return std::is_same_v<decltype(max_of(a, b)), const T&>;
  else return false;
}

template <class C, class V>
bool sum_is(const C& items, const V& want) {
  if constexpr (requires { sum_of(items); }) return sum_of(items) == want;
  else return false;
}

template <class A>
long length_or_minus_one(const A& array) {
  if constexpr (requires { length_of(array); }) return static_cast<long>(length_of(array));
  else return -1;
}

CHECK("max_of works for ints") {
  EXPECT_EQ(max_of(3, 7), 7);
  EXPECT_EQ(max_of(7, 3), 7);
  EXPECT_EQ(max_of(-1, -9), -1);
}

CHECK("max_of works for doubles and strings") {
  EXPECT(max_is(2.5, 1.5, 2.5), "max_of(2.5, 1.5) must be 2.5. A function that takes ints cuts the doubles down to 2 and 1.");
  EXPECT(max_is<std::string>("pear", "apple", "pear"),
         "max_of must work for two std::string values (\"pear\" is the larger). Make it a template.");
}

CHECK("max_of returns a reference to one of its arguments, not a copy") {
  const std::string a = "a long string that would need an allocation to copy";
  const std::string b = "b";
  EXPECT(max_is(a, b, b), "max_of(a, b) for two strings");
  EXPECT(max_returns_reference(a, b), "max_of must return const T&, so that comparing two big objects copies neither.");
}

CHECK("sum_of works for any container and element type") {
  EXPECT(sum_is(std::vector<int>{1, 2, 3}, 6), "sum_of of a vector of ints");
  EXPECT(sum_is(std::vector<double>{0.5, 0.25}, 0.75), "sum_of(std::vector<double>{0.5, 0.25}) must be 0.75, as a double.");
  EXPECT(sum_is(std::list<int>{10, 20}, 30), "sum_of must accept a std::list<int> too: write the template over the container type.");
  EXPECT(sum_is(std::vector<std::string>{"ab", "cd"}, std::string("abcd")), "sum_of of a vector of strings concatenates them.");
  EXPECT(sum_is(std::vector<int>{}, 0), "sum_of of an empty vector is 0.");
}

CHECK("length_of gives the size of an array of any type") {
  int five[5] = {};
  double three[3] = {};
  const char word[] = "hey";
  EXPECT_EQ(length_or_minus_one(five), 5L, "length_of an int[5]. Taking a pointer loses the size: take the array by reference");
  EXPECT_EQ(length_or_minus_one(three), 3L, "length_of a double[3] (-1 means it does not compile for this type)");
  EXPECT_EQ(length_or_minus_one(word), 4L, "length_of a char array holding \"hey\": 3 letters and the terminator (-1 means it does not compile)");
}
