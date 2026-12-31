#include <string>
#include <utility>
#include <vector>

class Thermostat {
 public:
  Thermostat(std::string room, double target) : room_(std::move(room)), target_(target) {}

  std::string room() { return room_; }
  double target() { return target_; }
  bool is_heating(double current) { return current < target_; }
  void set_target(double target) { target_ = target; }

 private:
  std::string room_;
  double target_;
};

// The highest target among the thermostats, or 0 when there are none.
double warmest_target(const std::vector<Thermostat>& all) {
  double best = 0;
  for (const Thermostat& t : all) {
    double target = const_cast<Thermostat&>(t).target();
    if (target > best) best = target;
  }
  return best;
}
