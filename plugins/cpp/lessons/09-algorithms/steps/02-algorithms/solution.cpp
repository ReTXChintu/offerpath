#include <algorithm>
#include <iterator>
#include <numeric>
#include <string>
#include <vector>

struct Player {
  std::string name;
  int score = 0;
};

// How many players have a score of at least pass_mark.
int count_passing(const std::vector<Player>& players, int pass_mark) {
  return static_cast<int>(std::count_if(players.begin(), players.end(), [pass_mark](const Player& p) {
    return p.score >= pass_mark;
  }));
}

// The names, in order.
std::vector<std::string> names_of(const std::vector<Player>& players) {
  std::vector<std::string> names;
  names.reserve(players.size());
  std::transform(players.begin(), players.end(), std::back_inserter(names),
                 [](const Player& p) { return p.name; });
  return names;
}

// The mean score; 0 for no players.
double average_score(const std::vector<Player>& players) {
  if (players.empty()) return 0;
  double total = std::accumulate(players.begin(), players.end(), 0.0,
                                 [](double sum, const Player& p) { return sum + p.score; });
  return total / static_cast<double>(players.size());
}

// Highest score first; equal scores by name, A to Z.
void rank(std::vector<Player>& players) {
  std::sort(players.begin(), players.end(), [](const Player& a, const Player& b) {
    if (a.score != b.score) return a.score > b.score;
    return a.name < b.name;
  });
}
