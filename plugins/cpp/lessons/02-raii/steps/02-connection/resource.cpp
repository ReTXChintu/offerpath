#include "resource.h"

#include <cstring>
#include <set>
#include <stdexcept>
#include <string>

namespace db {
namespace {
std::set<int>& handles() {
  static std::set<int> open_handles;
  return open_handles;
}
int next_handle = 0;
int wrong_closes = 0;
}  // namespace

int open(const char*) {
  handles().insert(++next_handle);
  return next_handle;
}

void close(int handle) {
  if (handles().erase(handle) == 0) wrong_closes++;
}

int query(int handle, const char* table) {
  if (!handles().count(handle)) throw std::runtime_error("the connection is not open");
  if (std::strcmp(table, "users") == 0) return 3;
  if (std::strcmp(table, "orders") == 0) return 5;
  throw std::runtime_error(std::string("unknown table: ") + table);
}

int open_count() { return static_cast<int>(handles().size()); }
int total_opened() { return next_handle; }
int bad_closes() { return wrong_closes; }

}  // namespace db
