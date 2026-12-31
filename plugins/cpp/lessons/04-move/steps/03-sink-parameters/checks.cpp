#include "main.cpp"
#include "lab.h"

// Long enough that std::string must allocate (no small-string buffer).
static std::string long_message(int n) {
  return "Message number " + std::to_string(n) + ": the quarterly numbers are in the shared folder";
}

CHECK("The inbox keeps and returns messages") {
  Inbox inbox(8);
  inbox.add("first");
  inbox.add(long_message(2));
  EXPECT_EQ(inbox.size(), std::size_t{2});
  EXPECT_EQ(inbox.take_last(), long_message(2));
  EXPECT_EQ(inbox.take_last(), std::string("first"));
  EXPECT_EQ(inbox.size(), std::size_t{0});
}

CHECK("add(std::move(text)) does not copy the text") {
  Inbox inbox(8);
  std::string text = long_message(1);
  int before = lab_alloc_count();
  inbox.add(std::move(text));
  int made = lab_alloc_count() - before;
  EXPECT_EQ(inbox.size(), std::size_t{1});
  EXPECT_EQ(made, 0, "allocations made by inbox.add(std::move(text)): the parameter must be moved into the vector, not copied");
}

CHECK("add(text) copies exactly once, and the caller keeps its string") {
  Inbox inbox(8);
  std::string text = long_message(7);
  int before = lab_alloc_count();
  inbox.add(text);
  int made = lab_alloc_count() - before;
  EXPECT_EQ(text, long_message(7), "the caller's string after inbox.add(text)");
  EXPECT_EQ(made, 1, "allocations made by inbox.add(text): one copy into the parameter, then a move");
}

CHECK("take_last moves the message out") {
  Inbox inbox(8);
  inbox.add(long_message(1));
  inbox.add(long_message(2));
  int before = lab_alloc_count();
  std::string last = inbox.take_last();
  int made = lab_alloc_count() - before;
  EXPECT_EQ(last, long_message(2));
  EXPECT_EQ(inbox.size(), std::size_t{1});
  EXPECT_EQ(made, 0, "allocations made by take_last(): move the last element out before removing it");
}

CHECK("take_all moves everything out and leaves the inbox empty") {
  Inbox inbox(8);
  for (int i = 1; i <= 5; i++) inbox.add(long_message(i));
  int before = lab_alloc_count();
  std::vector<std::string> all = inbox.take_all();
  int made = lab_alloc_count() - before;
  EXPECT_EQ(all.size(), std::size_t{5});
  EXPECT_EQ(all[0], long_message(1));
  EXPECT_EQ(all[4], long_message(5));
  EXPECT_EQ(inbox.size(), std::size_t{0}, "inbox.size() after take_all()");
  EXPECT_EQ(made, 0, "allocations made by take_all(): move the vector out, don't copy it");
  inbox.add("still usable");
  EXPECT_EQ(inbox.size(), std::size_t{1}, "The inbox must still work after take_all()");
}
