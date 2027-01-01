package app;

import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// Given: entity Company (getName())
//        entity Job (getTitle(); a lazy getCompany(); Set<String> getSkills(), lazy too)

record JobRow(String title, String company, int skills) {}

interface JobRepository extends JpaRepository<Job, Long> {
    List<Job> findAllByOrderByTitle();
}

@Service
class JobListService {
    private final JobRepository jobs;

    JobListService(JobRepository jobs) {
        this.jobs = jobs;
    }

    @Transactional(readOnly = true)
    public List<JobRow> list() {
        return jobs.findAllByOrderByTitle().stream()
                .map(job -> new JobRow(job.getTitle(), job.getCompany().getName(), job.getSkills().size()))
                .toList();
    }
}
