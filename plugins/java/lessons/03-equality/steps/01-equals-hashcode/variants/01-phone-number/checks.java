import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import lab.*;

class Checks {
    private static final Object HOME = new PhoneNumber("+91 98765-43210", "home");

    @Check("The same digits are the same number, whatever stands between them")
    void same() {
        Expect.equal(true, HOME.equals(new PhoneNumber("919876543210", "work")), "+91 98765-43210 equals 919876543210");
        Expect.equal(true, new PhoneNumber("919876543210", "work").equals(HOME), "the same question the other way round");
    }

    @Check("Other digits, null or another type: not equal, and no exception")
    void different() {
        Expect.equal(false, HOME.equals(new PhoneNumber("+91 98765-43211", "home")), "equals with another last digit");
        Expect.equal(false, HOME.equals(null), "equals null");
        Expect.equal(false, HOME.equals("+91 98765-43210"), "equals a String");
    }

    @Check("Equal numbers have the same hash code; sets and maps find them")
    void collections() {
        Expect.equal(HOME.hashCode(), new PhoneNumber("91 9876543210", "x").hashCode(), "the hash code of an equal number");
        Set<Object> set = new HashSet<>(Set.of(HOME));
        set.add(new PhoneNumber("(91) 98765 43210", "work"));
        Expect.equal(1, set.size(), "size of a set with two spellings of one number");
        Map<Object, String> names = new HashMap<>(Map.of(HOME, "Asha"));
        Expect.equal("Asha", names.get(new PhoneNumber("919876543210", "")), "the name found with another spelling");
    }

    @Check("Hash codes spread")
    void spread() {
        Set<Integer> codes = new HashSet<>();
        for (int i = 0; i < 1000; i++) codes.add(new PhoneNumber("98765" + (10_000 + i), "home").hashCode());
        Expect.that(codes.size() > 500, "1,000 numbers gave only " + codes.size() + " different hash codes.");
    }
}
