#include "resource.h"

#include <string>

// Opens the database in its constructor and closes it in its destructor.
class Connection {
 public:
  explicit Connection(const char* name) : handle_(db::open(name)) {}
  ~Connection() { db::close(handle_); }

  Connection(const Connection&) = delete;
  Connection& operator=(const Connection&) = delete;

  int handle() const { return handle_; }

 private:
  int handle_;
};

// The number of rows of a table, or -1 for an empty table name.
int count_rows(const std::string& table) {
  Connection connection("main");
  if (table.empty()) return -1;
  return db::query(connection.handle(), table.c_str());
}
