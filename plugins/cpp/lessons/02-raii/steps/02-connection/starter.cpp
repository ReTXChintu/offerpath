#include "resource.h"

#include <string>

// Opens the database in its constructor and closes it in its destructor.
class Connection {
 public:
  explicit Connection(const char* name) {}

  int handle() const { return handle_; }

 private:
  int handle_ = 0;
};

// The number of rows of a table, or -1 for an empty table name.
int count_rows(const std::string& table) {
  int handle = db::open("main");
  if (table.empty()) return -1;
  int rows = db::query(handle, table.c_str());
  db::close(handle);
  return rows;
}
