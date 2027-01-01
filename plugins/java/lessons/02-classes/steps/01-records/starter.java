import java.util.List;

record JobPost(String title, int salary, List<String> skills) {

    JobPost withSalary(int newSalary) {
        return this;
    }
}
