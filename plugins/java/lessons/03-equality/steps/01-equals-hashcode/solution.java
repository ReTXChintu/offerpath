import java.util.Locale;
import java.util.Objects;

class Skill {
    private final String name;
    private final int years;

    Skill(String name, int years) {
        this.name = Objects.requireNonNull(name);
        this.years = years;
    }

    String name() {
        return name;
    }

    int years() {
        return years;
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof Skill other && name.equalsIgnoreCase(other.name);
    }

    @Override
    public int hashCode() {
        return name.toLowerCase(Locale.ROOT).hashCode();
    }
}
