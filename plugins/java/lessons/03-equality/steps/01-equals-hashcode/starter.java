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

    public boolean equals(Skill other) {
        return other.name.equals(name);
    }
}
