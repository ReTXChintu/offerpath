import java.util.Arrays;
import java.util.List;
import java.util.Map;
import lab.*;

class Checks {
    /** A text with the same letters that is another object, like one read from a request. */
    private static String typed(String s) {
        return new String(s);
    }

    @Check("sameRole compares the text, not the object")
    void content() {
        Expect.equal(true, Roles.sameRole(typed("admin"), typed("admin")), "sameRole of two texts \"admin\"");
        Expect.equal(false, Roles.sameRole("admin", "user"), "sameRole(\"admin\", \"user\")");
    }

    @Check("sameRole accepts null on either side")
    void nulls() {
        Expect.equal(true, Roles.sameRole(null, null), "sameRole(null, null)");
        Expect.equal(false, Roles.sameRole(null, "admin"), "sameRole(null, \"admin\")");
        Expect.equal(false, Roles.sameRole("admin", null), "sameRole(\"admin\", null)");
    }

    @Check("count works for big ids too")
    void big() {
        Expect.equal(2, Roles.count(List.of(7, 8, 7), 7), "count of 7 in [7, 8, 7]");
        List<Integer> ids = List.of(Integer.valueOf("70001"), Integer.valueOf("8"), Integer.valueOf("70001"));
        Expect.equal(2, Roles.count(ids, Integer.valueOf("70001")), "count of 70001 in [70001, 8, 70001]");
    }

    @Check("count never counts null and doesn't crash on it")
    void countNull() {
        Expect.equal(1, Roles.count(Arrays.asList(null, 5000, null), Integer.valueOf("5000")), "count of 5000 in [null, 5000, null]");
        Expect.equal(0, Roles.count(Arrays.asList(null, 5000, null), null), "count of null in [null, 5000, null]");
    }

    @Check("visits: 0 for a user who isn't in the map")
    void visits() {
        Expect.equal(3, Roles.visits(Map.of("asha", 3), "asha"), "visits of asha");
        Expect.equal(0, Roles.visits(Map.of("asha", 3), "ravi"), "visits of ravi, who isn't in the map");
    }
}
