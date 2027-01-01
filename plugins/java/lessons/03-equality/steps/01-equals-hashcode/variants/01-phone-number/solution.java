class PhoneNumber {
    private final String text;
    private final String label;

    PhoneNumber(String text, String label) {
        this.text = text;
        this.label = label;
    }

    String text() {
        return text;
    }

    String label() {
        return label;
    }

    private String digits() {
        return text.replaceAll("\\D", "");
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof PhoneNumber other && digits().equals(other.digits());
    }

    @Override
    public int hashCode() {
        return digits().hashCode();
    }
}
