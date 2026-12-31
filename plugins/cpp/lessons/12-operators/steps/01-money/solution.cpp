#include <compare>
#include <ostream>

struct Money {
  long cents = 0;

  Money& operator+=(const Money& other) {
    cents += other.cents;
    return *this;
  }

  auto operator<=>(const Money&) const = default;
};

Money operator+(Money a, const Money& b) {
  a += b;
  return a;
}

std::ostream& operator<<(std::ostream& out, const Money& m) {
  long rest = m.cents % 100;
  out << '$' << m.cents / 100 << '.' << (rest < 10 ? "0" : "") << rest;
  return out;
}
