sealed interface Outcome permits Rejected, Interview {}

record Rejected(String reason) implements Outcome {}

record Interview(int round, boolean online) implements Outcome {}

// TODO: record Offer

class Outcomes {
    static String describe(Outcome outcome) {
        return switch (outcome) {
            case Rejected(String reason) -> "Rejected: " + reason;
            case Interview i -> "Round " + i.round();
        };
    }
}
