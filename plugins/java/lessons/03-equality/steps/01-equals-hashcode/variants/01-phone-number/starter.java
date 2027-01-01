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

    // TODO: equals and hashCode
}
