package lab;

/** A failed check. The message is shown as it is; expected and got (when set) show as "expected … got …". */
public final class CheckFailed extends AssertionError {
    public final String expected;
    public final String got;

    public CheckFailed(String message) {
        this(message, null, null);
    }

    public CheckFailed(String message, String expected, String got) {
        super(message);
        this.expected = expected;
        this.got = got;
    }
}
