package app;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@SpringBootApplication
class App {}

record Contact(String email) {}

record NewJob(
        String title,
        Integer salary,
        List<String> skills,
        Contact contact) {}

@RestController
class JobController {
    @PostMapping("/jobs")
    @ResponseStatus(HttpStatus.CREATED)
    NewJob add(@RequestBody NewJob body) {
        return body;
    }
}
