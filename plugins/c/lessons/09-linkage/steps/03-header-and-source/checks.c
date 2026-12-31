#include "counter.h"
#include "report.h"
#include "counter.h" /* twice on purpose: an include guard makes this harmless */
#include "lab.h"

CHECK("counter_next hands out 1, 2, 3") {
  counter_total = 0;
  EXPECT_INT(counter_next().id, 1);
  EXPECT_INT(counter_next().id, 2);
  EXPECT_INT(counter_next().id, 3);
  EXPECT_INT(counter_total, 3, "counter_total after three tickets");
}

CHECK("report.c reads the same counter_total") {
  counter_total = 0;
  for (int i = 0; i < 50; i++) counter_next();
  EXPECT_INT(report_percent(200), 25, "report_percent(200) after 50 tickets");
  EXPECT_INT(report_percent(20), 100, "report_percent(20) after 50 tickets: never above 100");
}

CHECK("Ids stop growing at 1000") {
  counter_total = 998;
  EXPECT_INT(counter_next().id, 999);
  EXPECT_INT(counter_next().id, 1000);
  EXPECT_INT(counter_next().id, 1000);
}
