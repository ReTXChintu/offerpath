import java.math.BigDecimal;
import lab.*;

class Checks {
    @Check("A small salary: 5,000,000 paise a month is 60,000,000 a year")
    void small() {
        Expect.equal(60_000_000L, Pay.yearlyPaise(5_000_000), "yearlyPaise(5_000_000)");
    }

    @Check("A big salary doesn't wrap around to a wrong number")
    void big() {
        Expect.equal(2_400_000_000L, Pay.yearlyPaise(200_000_000), "yearlyPaise(200_000_000)",
                "The multiplication was done in int, which ends at 2,147,483,647.");
        Expect.equal(24_000_000_000L, Pay.yearlyPaise(2_000_000_000), "yearlyPaise(2_000_000_000)");
    }

    @Check("GST: 100.00 becomes 118.00")
    void gst() {
        Expect.equal("118.00", String.valueOf(Pay.withGst(new BigDecimal("100.00"))), "withGst(100.00)");
        Expect.equal("0.00", String.valueOf(Pay.withGst(new BigDecimal("0"))), "withGst(0)");
    }

    @Check("GST is exact to the paisa, half rounded up")
    void rounding() {
        // 1.25 * 1.18 = 1.475, which a double stores as a little less
        Expect.equal("1.48", String.valueOf(Pay.withGst(new BigDecimal("1.25"))), "withGst(1.25)");
        Expect.equal("117.88", String.valueOf(Pay.withGst(new BigDecimal("99.90"))), "withGst(99.90)");
        Expect.equal("1456311111111.09", String.valueOf(Pay.withGst(new BigDecimal("1234161958568.72"))), "withGst(1234161958568.72)");
    }
}
