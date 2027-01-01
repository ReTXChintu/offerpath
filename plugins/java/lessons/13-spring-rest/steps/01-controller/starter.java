package app;

import java.net.URI;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// Given: record Job(long id, String title, String company)
//        bean JobStore: List<Job> all(); Optional<Job> find(long id);
//                       Job add(String title, String company); boolean remove(long id)

record NewJob(String title, String company) {}

@RestController
@RequestMapping("/jobs")
class JobController {
    private final JobStore store;

    JobController(JobStore store) {
        this.store = store;
    }

    @GetMapping
    List<Job> list() {
        return store.all();
    }

    // TODO: GET /jobs/{id}, POST /jobs, DELETE /jobs/{id}, and ?company=
}
