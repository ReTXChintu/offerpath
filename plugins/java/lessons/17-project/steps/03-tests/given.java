package app;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.net.URI;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@SpringBootApplication
class App {}

enum Status {
    SAVED, APPLIED, INTERVIEW, OFFER, REJECTED
}

record Application(long id, String company, String title, Status status) {}

class IllegalMove extends RuntimeException {
    IllegalMove(Status from, Status to) {
        super("An application can't move from " + from + " to " + to);
    }
}

class ApplicationNotFound extends RuntimeException {
    ApplicationNotFound(long id) {
        super("There is no application " + id);
    }
}

interface TrackerService {
    Application add(String company, String title);

    Application move(long id, Status next);
}

record NewApplication(@NotBlank String company, @NotBlank String title) {}

record StatusChange(@NotNull Status status) {}

@RestController
@RequestMapping("/applications")
class TrackerController {
    private final TrackerService service;

    TrackerController(TrackerService service) {
        this.service = service;
    }

    @PostMapping
    ResponseEntity<Application> add(@Valid @RequestBody NewApplication body) {
        Application saved = service.add(body.company(), body.title());
        return ResponseEntity.created(URI.create("/applications/" + saved.id())).body(saved);
    }

    @PatchMapping("/{id}/status")
    Application move(@PathVariable long id, @Valid @RequestBody StatusChange body) {
        return service.move(id, body.status());
    }
}

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler
    ProblemDetail notFound(ApplicationNotFound e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler
    ProblemDetail conflict(IllegalMove e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }
}
