#include <string>
#include <vector>

// Adds bonus to every score.
void add_bonus(std::vector<int> scores, int bonus) {
  for (int& s : scores) s += bonus;
}

// The sum of the scores.
long total(std::vector<int> scores) {
  long sum = 0;
  for (int s : scores) sum += s;
  return sum;
}

// The longest name; the first one when several are equally long.
std::string longest(std::vector<std::string> names) {
  std::string best;
  for (const std::string& name : names) {
    if (name.size() > best.size()) best = name;
  }
  return best;
}
