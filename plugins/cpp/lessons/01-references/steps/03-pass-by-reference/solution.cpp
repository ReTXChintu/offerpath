#include <string>
#include <vector>

// Adds bonus to every score.
void add_bonus(std::vector<int>& scores, int bonus) {
  for (int& s : scores) s += bonus;
}

// The sum of the scores.
long total(const std::vector<int>& scores) {
  long sum = 0;
  for (int s : scores) sum += s;
  return sum;
}

// The longest name; the first one when several are equally long.
const std::string& longest(const std::vector<std::string>& names) {
  static const std::string none;
  const std::string* best = &none;
  for (const std::string& name : names) {
    if (name.size() > best->size()) best = &name;
  }
  return *best;
}
