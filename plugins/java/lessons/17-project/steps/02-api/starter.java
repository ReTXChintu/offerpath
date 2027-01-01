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

record ApplicationView(long id, String company, String title, Status status, LocalDate appliedOn) {}

record PageView(List<ApplicationView> items, long total) {}

@RestController
@RequestMapping("/applications")
class TrackerController {
    private final TrackerService service;

    TrackerController(TrackerService service) {
        this.service = service;
    }

    // TODO
}
