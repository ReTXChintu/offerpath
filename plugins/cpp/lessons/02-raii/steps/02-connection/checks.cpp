#include "main.cpp"
#include "lab.h"

#include <stdexcept>

CHECK("A Connection opens in its constructor and closes at the end of its scope") {
  EXPECT_EQ(db::open_count(), 0);
  {
    Connection c("main");
    EXPECT_EQ(db::open_count(), 1, "open connections while a Connection object is alive");
    EXPECT(c.handle() > 0, "handle() must return the handle db::open gave.");
    EXPECT_EQ(db::query(c.handle(), "orders"), 5, "a query through the Connection's handle");
  }
  EXPECT_EQ(db::open_count(), 0, "open connections after the Connection went out of scope: its destructor must call db::close");
  EXPECT_EQ(db::bad_closes(), 0, "closes of a handle that was not open");
}

CHECK("A Connection can't be copied") {
  EXPECT(!std::is_copy_constructible_v<Connection>,
         "Connection must not be copyable: a copy would hold the same handle and close it a second time. Delete the copy constructor.");
  EXPECT(!std::is_copy_assignable_v<Connection>,
         "Connection must not be copy-assignable. Delete the copy assignment operator.");
}

CHECK("count_rows returns the rows and closes the connection") {
  EXPECT_EQ(count_rows("users"), 3);
  EXPECT_EQ(count_rows("orders"), 5);
  EXPECT_EQ(db::open_count(), 0, "open connections after two calls of count_rows");
  EXPECT_EQ(db::total_opened(), 2, "connections opened by two calls of count_rows");
}

CHECK("The early return closes the connection too") {
  EXPECT_EQ(count_rows(""), -1);
  EXPECT_EQ(db::open_count(), 0, "open connections after count_rows(\"\") returned early");
}

CHECK("An exception closes the connection too, and still reaches the caller") {
  EXPECT_THROWS(count_rows("ghosts"), std::runtime_error, "count_rows(\"ghosts\"): the unknown-table exception must escape");
  EXPECT_EQ(db::open_count(), 0, "open connections after count_rows threw");
  EXPECT_EQ(db::bad_closes(), 0, "closes of a handle that was not open");
}
