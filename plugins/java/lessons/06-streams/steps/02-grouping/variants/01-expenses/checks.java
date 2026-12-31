import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lab.*;

class Checks {
    private static final List<Expense> EXPENSES = List.of(
            new Expense("travel", "IRCTC", 900),
            new Expense("food", "Swiggy", 300),
            new Expense("travel", "Uber", 250),
            new Expense("food", "Zomato", 450),
            new Expense("travel", "IRCTC", 900),
            new Expense("books", "Crossword", 700));

    @Check("totalByCategory adds up and is sorted")
    void total() {
        var totals = Report.totalByCategory(EXPENSES);
        Expect.equal(Map.of("travel", 2050, "food", 750, "books", 700), totals, "totalByCategory(expenses)");
        Expect.equal(List.of("books", "food", "travel"), new ArrayList<>(totals.keySet()), "the categories in the order of the map");
    }

    @Check("shopsByCategory: each shop once, in order")
    void shops() {
        Expect.equal(Map.of("travel", List.of("IRCTC", "Uber"), "food", List.of("Swiggy", "Zomato"), "books", List.of("Crossword")),
                Report.shopsByCategory(EXPENSES), "shopsByCategory(expenses)");
    }

    @Check("biggest: one per category, the first with equal amounts")
    void biggest() {
        var got = Report.biggest(EXPENSES);
        Expect.equal(3, got.size(), "number of categories");
        Expect.equal("Zomato", got.get("food").shop(), "the shop of the biggest food expense");
        Expect.that(got.get("travel") == EXPENSES.get(0), "Of two equal travel expenses the first one in the list should stay.");
    }

    @Check("No expenses give empty maps")
    void none() {
        Expect.equal(0, Report.totalByCategory(List.of()).size() + Report.shopsByCategory(List.of()).size() + Report.biggest(List.of()).size(),
                "entries in the three maps");
    }
}
