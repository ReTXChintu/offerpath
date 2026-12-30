#include "main.cpp"
#include "lab.h"

static std::vector<Player> team() {
  return {{"Dev", 40}, {"Asha", 90}, {"Zoya", 70}, {"Kiran", 70}, {"Ravi", 15}, {"Bela", 70}};
}

CHECK("count_passing counts scores at or above the pass mark") {
  EXPECT_EQ(count_passing(team(), 70), 4);
  EXPECT_EQ(count_passing(team(), 71), 1);
  EXPECT_EQ(count_passing(team(), 0), 6);
  EXPECT_EQ(count_passing({}, 50), 0);
}

CHECK("names_of gives the names in order") {
  EXPECT_EQ(names_of(team()), std::vector<std::string>({"Dev", "Asha", "Zoya", "Kiran", "Ravi", "Bela"}));
  EXPECT_EQ(names_of({}), std::vector<std::string>{});
}

CHECK("average_score is a double, not cut to a whole number") {
  EXPECT_EQ(average_score({{"a", 1}, {"b", 2}}), 1.5, "the average of 1 and 2. An integer total divided by a count is an integer division");
  EXPECT_EQ(average_score(team()), 355.0 / 6.0);
  EXPECT_EQ(average_score({}), 0.0);
}

CHECK("rank sorts by score, highest first, then by name") {
  std::vector<Player> players = team();
  rank(players);
  EXPECT_EQ(names_of(players), std::vector<std::string>({"Asha", "Bela", "Kiran", "Zoya", "Dev", "Ravi"}));
}

CHECK("rank works when every score is the same") {
  std::vector<Player> players;
  for (int i = 0; i < 40; i++) players.push_back({std::string(1, static_cast<char>('z' - i % 26)) + std::to_string(i), 50});
  rank(players);
  bool sorted = std::is_sorted(players.begin(), players.end(),
                               [](const Player& a, const Player& b) { return a.name < b.name; });
  EXPECT(sorted, "40 players with the same score must come out ordered by name.");
}
