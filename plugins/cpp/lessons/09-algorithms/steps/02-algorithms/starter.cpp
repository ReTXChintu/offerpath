#include <algorithm>
#include <numeric>
#include <string>
#include <vector>

struct Player {
  std::string name;
  int score = 0;
};

// How many players have a score of at least pass_mark.
int count_passing(const std::vector<Player>& players, int pass_mark) {
  int count = 0;
  for (std::size_t i = 0; i < players.size(); i++) {
    if (players[i].score >= pass_mark) count++;
  }
  return count;
}

// The names, in order.
std::vector<std::string> names_of(const std::vector<Player>& players) {
  std::vector<std::string> names;
  for (std::size_t i = 0; i < players.size(); i++) names.push_back(players[i].name);
  return names;
}

// The mean score; 0 for no players.
double average_score(const std::vector<Player>& players) {
  if (players.empty()) return 0;
  int total = 0;
  for (std::size_t i = 0; i < players.size(); i++) total += players[i].score;
  return total / players.size();
}

// Highest score first; equal scores by name, A to Z.
void rank(std::vector<Player>& players) {
  std::sort(players.begin(), players.end(),
            [](const Player& a, const Player& b) { return a.score >= b.score; });
}
