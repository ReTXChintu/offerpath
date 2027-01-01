import java.util.ArrayList;
import java.util.List;
import lab.*;

class Checks {
    private static final List<String> WORDS = List.of("spring", "java", "sql", "java", "docker", "spring", "java", "kafka", "aws");

    @Check("unique keeps the order of the first appearance")
    void unique() {
        Expect.equal(List.of("spring", "java", "sql", "docker", "kafka", "aws"), Skills.unique(WORDS), "unique(...)");
        Expect.equal(List.of(), Skills.unique(List.of()), "unique of no words");
    }

    @Check("count is right")
    void count() {
        var counts = Skills.count(WORDS);
        Expect.equal(3, counts.get("java"), "count of java");
        Expect.equal(2, counts.get("spring"), "count of spring");
        Expect.equal(1, counts.get("aws"), "count of aws");
        Expect.equal(6, counts.size(), "number of different words");
    }

    @Check("count is sorted from A to Z")
    void sorted() {
        Expect.equal(List.of("aws", "docker", "java", "kafka", "spring", "sql"), new ArrayList<>(Skills.count(WORDS).keySet()), "the words in the order of the map");
    }

    @Check("lastThree: newest first, and short lists too")
    void last() {
        Expect.equal(List.of("aws", "kafka", "java"), Skills.lastThree(WORDS), "lastThree(...)");
        Expect.equal(List.of("b", "a"), Skills.lastThree(List.of("a", "b")), "lastThree([a, b])");
        Expect.equal(List.of(), Skills.lastThree(List.of()), "lastThree([])");
    }

    @Check("The list that was passed in is not changed")
    void untouched() {
        List<String> mine = new ArrayList<>(WORDS);
        Skills.unique(mine);
        Skills.count(mine);
        Skills.lastThree(mine);
        Expect.equal(WORDS, mine, "the caller's list afterwards");
    }
}
