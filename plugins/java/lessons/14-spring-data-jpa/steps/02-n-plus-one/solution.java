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
    @Query("select new app.JobRow(j.title, c.name, size(j.skills)) from Job j join j.company c order by j.title")
    List<JobRow> findRows();
}

@Service
class JobListService {
    private final JobRepository jobs;

    JobListService(JobRepository jobs) {
        this.jobs = jobs;
    }

    @Transactional(readOnly = true)
    public List<JobRow> list() {
        return jobs.findRows();
    }
}
