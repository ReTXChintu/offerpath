sealed interface Outcome permits Rejected, Interview, Offer {}

record Rejected(String reason) implements Outcome {}

record Interview(int round, boolean online) implements Outcome {}

record Offer(int salary) implements Outcome {}

class Outcomes {
    static String describe(Outcome outcome) {
        return switch (outcome) {
            case Rejected(String reason) when reason.isBlank() -> "Rejected without a reason";
            case Rejected(String reason) -> "Rejected: " + reason;
            case Interview(int round, boolean online) -> "Round " + round + (online ? ", online" : ", at the office");
            case Offer(int salary) -> "Offer: " + salary;
        };
    }
}
