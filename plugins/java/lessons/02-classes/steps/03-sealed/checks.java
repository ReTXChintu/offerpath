import lab.*;

class Checks {
    @Check("Rejected, with and without a reason")
    void rejected() {
        Expect.equal("Rejected: no Kafka experience", Outcomes.describe(new Rejected("no Kafka experience")), "a rejection with a reason");
        Expect.equal("Rejected without a reason", Outcomes.describe(new Rejected("  ")), "a rejection with a blank reason");
    }

    @Check("Interview: online or at the office")
    void interview() {
        Expect.equal("Round 2, online", Outcomes.describe(new Interview(2, true)), "an online interview");
        Expect.equal("Round 1, at the office", Outcomes.describe(new Interview(1, false)), "an interview at the office");
    }

    @Check("Offer is a permitted outcome")
    void offer() throws Exception {
        Class<?> type;
        try {
            type = Class.forName("Offer", true, Checks.class.getClassLoader());
        } catch (ClassNotFoundException e) {
            throw Expect.fail("There is no record Offer yet.");
        }
        Expect.that(type.isRecord() && Outcome.class.isAssignableFrom(type), "Offer should be a record that implements Outcome.");
        var constructor = type.getDeclaredConstructor(int.class);
        constructor.setAccessible(true);
        Expect.equal("Offer: 1800000", Outcomes.describe((Outcome) constructor.newInstance(1_800_000)), "an offer");
    }
}
