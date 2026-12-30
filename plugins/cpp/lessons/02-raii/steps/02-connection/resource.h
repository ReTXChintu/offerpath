// The database API of this step. It counts what is open, so the checks can
// see whether every connection was closed.
#pragma once

namespace db {

// Opens the database; returns a handle (1, 2, 3, ...).
int open(const char* name);

// Closes a handle. Closing one that is not open is recorded as a mistake.
void close(int handle);

// The number of rows of a table: "users" has 3, "orders" has 5.
// Throws std::runtime_error for any other table, or for a handle that is not open.
int query(int handle, const char* table);

// For the checks.
int open_count();        // handles open right now
int total_opened();      // handles ever opened
int bad_closes();        // closes of a handle that was not open (a double close)

}  // namespace db
