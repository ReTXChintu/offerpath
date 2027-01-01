import java.math.BigDecimal;
import java.math.RoundingMode;

class Pay {
    private static final BigDecimal GST_FACTOR = new BigDecimal("1.18");

    /** Twelve months of pay. */
    static long yearlyPaise(int monthlyPaise) {
        return monthlyPaise * 12L;
    }

    /** The price plus 18% GST, with 2 decimals. */
    static BigDecimal withGst(BigDecimal price) {
        return price.multiply(GST_FACTOR).setScale(2, RoundingMode.HALF_UP);
    }
}
