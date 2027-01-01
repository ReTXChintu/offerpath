package app;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@SpringBootApplication
class App {}

class JobNotFound extends RuntimeException {
    JobNotFound(long id) {
        super("There is no job " + id);
    }
}

class JobClosed extends RuntimeException {
    JobClosed(long id) {
        super("Job " + id + " takes no more applications");
    }
}

record Candidate(@NotBlank String name, @NotBlank @Email String email) {}

@RestController
class JobController {
    @GetMapping("/jobs/{id}")
    String job(@PathVariable long id) {
        if (id == 13) throw new IllegalStateException("connection to db-7.internal refused for user jobs_rw");
        throw new JobNotFound(id);
    }

    @PostMapping("/jobs/{id}/apply")
    String apply(@PathVariable long id, @Valid @RequestBody Candidate candidate) {
        throw new JobClosed(id);
    }
}
