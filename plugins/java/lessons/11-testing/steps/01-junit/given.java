import java.time.DayOfWeek;
import java.time.LocalDate;

class Leave {
    /** The working days from `from` to `to`, both included. Saturday and Sunday are free. */
    static int workingDays(LocalDate from, LocalDate to) {
        if (to.isBefore(from)) throw new IllegalArgumentException("The leave ends before it starts");
        int days = 0;
        for (LocalDate day = from; !day.isAfter(to); day = day.plusDays(1)) {
            boolean free = day.getDayOfWeek() == DayOfWeek.SATURDAY || day.getDayOfWeek() == DayOfWeek.SUNDAY;
            if (!free) days++;
        }
        return days;
    }

    /** May somebody with this many days left take that leave? */
    static boolean allowed(int daysLeft, LocalDate from, LocalDate to) {
        return daysLeft >= workingDays(from, to);
    }
}
