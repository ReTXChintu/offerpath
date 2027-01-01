import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lab.*;

class Checks {
    @Check("Same name, any case and any years: equal")
    void same() {
        Object java = new Skill("Java", 1);
        Expect.equal(true, java.equals(new Skill("Java", 1)), "Java equals another Java, asked through a variable of type Object");
        Expect.equal(true, java.equals(new Skill("jaVA", 5)), "Java equals jaVA with other years");
        Expect.equal(true, java.equals(java), "Java equals itself");
    }

    @Check("Another name, null or another type: not equal, and no exception")
    void different() {
        Object java = new Skill("Java", 1);
        Expect.equal(false, java.equals(new Skill("Kotlin", 1)), "Java equals Kotlin");
        Expect.equal(false, java.equals(null), "Java equals null");
        Expect.equal(false, java.equals("Java"), "Java equals the String \"Java\"");
    }

    @Check("Equal skills have the same hash code")
    void hash() {
        Expect.equal(new Skill("Java", 1).hashCode(), new Skill("Java", 9).hashCode(), "hash code of Java with other years");
        Expect.equal(new Skill("Spring Boot", 1).hashCode(), new Skill("SPRING boot", 1).hashCode(), "hash code of \"SPRING boot\"");
    }

    @Check("A set keeps one of them, a map finds it")
    void collections() {
        Set<Skill> set = new HashSet<>(List.of(new Skill("Java", 1), new Skill("SQL", 2)));
        set.add(new Skill("JAVA", 3));
        Expect.equal(2, set.size(), "size of the set after adding JAVA to Java and SQL");
        Map<Skill, String> notes = new HashMap<>(Map.of(new Skill("Java", 1), "read about records"));
        Expect.equal("read about records", notes.get(new Skill("java", 0)), "the note found with the key java");
    }

    @Check("Hash codes spread: 1,000 skills don't share a few buckets")
    void spread() {
        Set<Integer> codes = new HashSet<>();
        for (int i = 0; i < 1000; i++) codes.add(new Skill("skill " + i, i).hashCode());
        Expect.that(codes.size() > 500, "1,000 different skills gave only " + codes.size()
                + " different hash codes. That is allowed, but a map of them is as slow as a list.");
    }
}
