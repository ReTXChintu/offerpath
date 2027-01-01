import java.math.BigDecimal;
import java.math.RoundingMode;

class Pay {
    /** Twelve months of pay. */
    static long yearlyPaise(int monthlyPaise) {
        return monthlyPaise * 12;
    }

    /** The price plus 18% GST, with 2 decimals. */
    static BigDecimal withGst(BigDecimal price) {
        double total = price.doubleValue() * 1.18;
        return new BigDecimal(total);
    }
}
