import java.util.List;

record JobPost(String title, int salary, List<String> skills) {

    JobPost {
        if (title == null || title.isBlank()) throw new IllegalArgumentException("A job needs a title");
        if (salary < 0) throw new IllegalArgumentException("The salary can't be negative");
        title = title.strip();
        skills = List.copyOf(skills);
    }

    JobPost withSalary(int newSalary) {
        return new JobPost(title, newSalary, skills);
    }
}
