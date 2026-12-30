#include <compare>
#include <ostream>

struct Money {
  long cents = 0;
};

Money operator+(Money& a, const Money& b) {
  a.cents += b.cents;
  return a;
}

bool operator==(const Money& a, const Money& b) { return a.cents == b.cents; }
bool operator<(const Money& a, const Money& b) { return a.cents <= b.cents; }

std::ostream& operator<<(std::ostream& out, const Money& m) {
  out << '$' << m.cents / 100 << '.' << m.cents % 100;
  return out;
}
