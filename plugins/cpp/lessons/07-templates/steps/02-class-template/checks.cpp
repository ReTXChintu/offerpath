#include "main.cpp"
#include "lab.h"

#include <string>

static std::string long_text(int n) {
  return "element number " + std::to_string(n) + ", long enough to live on the heap";
}

CHECK("A stack of ints is last in, first out") {
  Stack<int> s;
  EXPECT(s.empty(), "A new stack is empty.");
  s.push(1);
  s.push(2);
  s.push(3);
  EXPECT_EQ(s.size(), std::size_t{3});
  EXPECT_EQ(s.top(), 3);
  EXPECT_EQ(s.pop(), 3);
  EXPECT_EQ(s.pop(), 2);
  EXPECT_EQ(s.pop(), 1);
  EXPECT(s.empty(), "After three pops the stack is empty again.");
}

CHECK("The same template makes a stack of strings") {
  Stack<std::string> s;
  s.push("first");
  s.push(long_text(2));
  EXPECT_EQ(s.top(), long_text(2));
  EXPECT_EQ(s.pop(), long_text(2));
  EXPECT_EQ(s.pop(), std::string("first"));
}

CHECK("pop() on an empty stack throws std::out_of_range") {
  Stack<int> s;
  EXPECT_THROWS(s.pop(), std::out_of_range, "pop() on an empty stack");
  s.push(5);
  s.pop();
  EXPECT_THROWS(s.pop(), std::out_of_range, "pop() after the last element was removed");
}

CHECK("top() on an empty stack throws std::out_of_range") {
  const Stack<std::string> s;
  EXPECT_THROWS(s.top(), std::out_of_range, "top() on an empty stack");
}

CHECK("push and pop move, they don't copy") {
  Stack<std::string> s;
  s.push("warm up the vector");
  s.push("so that it does not grow below");
  s.push("x");
  s.pop();
  std::string text = long_text(9);
  int before = lab_alloc_count();
  s.push(std::move(text));
  int pushed = lab_alloc_count() - before;
  before = lab_alloc_count();
  std::string out = s.pop();
  int popped = lab_alloc_count() - before;
  EXPECT_EQ(out, long_text(9));
  EXPECT_EQ(pushed, 0, "allocations made by s.push(std::move(text)): move the parameter into the vector");
  EXPECT_EQ(popped, 0, "allocations made by s.pop(): move the element out, don't copy it");
}
