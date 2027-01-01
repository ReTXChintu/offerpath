package app;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

// Given: bean TrackerService
//          JobApplication add(String company, String title)            DuplicateApplication
//          JobApplication move(long id, Status next)                   ApplicationNotFound, IllegalMove
//          Page<JobApplication> page(Status statusOrNull, Pageable p)
//        entity JobApplication: getId(), getCompany(), getTitle(), getStatus(), getAppliedOn(), …

record ApplicationView(long id, String company, String title, Status status, LocalDate appliedOn) {
    static ApplicationView of(JobApplication a) {
        return new ApplicationView(a.getId(), a.getCompany(), a.getTitle(), a.getStatus(), a.getAppliedOn());
    }
}

record PageView(List<ApplicationView> items, long total) {}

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
    ResponseEntity<ApplicationView> add(@Valid @RequestBody NewApplication body) {
        ApplicationView view = ApplicationView.of(service.add(body.company(), body.title()));
        return ResponseEntity.created(URI.create("/applications/" + view.id())).body(view);
    }

    @PatchMapping("/{id}/status")
    ApplicationView move(@PathVariable long id, @Valid @RequestBody StatusChange body) {
        return ApplicationView.of(service.move(id, body.status()));
    }

    @GetMapping
    PageView list(
            @RequestParam(required = false) Status status,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        Page<ApplicationView> found = service.page(status, PageRequest.of(page, size, Sort.by("id").descending()))
                .map(ApplicationView::of);
        return new PageView(found.getContent(), found.getTotalElements());
    }
}

@RestControllerAdvice
class ApiErrors extends ResponseEntityExceptionHandler {
    @ExceptionHandler
    ProblemDetail notFound(ApplicationNotFound e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler({DuplicateApplication.class, IllegalMove.class})
    ProblemDetail conflict(RuntimeException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }
}
