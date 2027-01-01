package app;

import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

// Given: entities Candidate (getJobId(), getName(), hire(), isHired()) and Job (close(), isOpen()),
//        their repositories CandidateRepository and JobRepository,
//        bean Letters: void send(String name) throws LetterException      (a checked exception)

@Service
class HiringService {
    private static final Logger log = LoggerFactory.getLogger(HiringService.class);

    private final CandidateRepository candidates;
    private final JobRepository jobs;
    private final Letters letters;

    HiringService(CandidateRepository candidates, JobRepository jobs, Letters letters) {
        this.candidates = candidates;
        this.jobs = jobs;
        this.letters = letters;
    }

    public int hireAll(List<Long> ids) {
        int hired = 0;
        for (Long id : ids) {
            try {
                hire(id);
                hired++;
            } catch (Exception e) {
                log.warn("Candidate {} was not hired: {}", id, e.getMessage());
            }
        }
        return hired;
    }

    @Transactional
    public void hire(long id) throws LetterException {
        Candidate candidate = candidates.findById(id).orElseThrow();
        candidate.hire();
        candidates.save(candidate);
        Job job = jobs.findById(candidate.getJobId()).orElseThrow();
        job.close();
        jobs.save(job);
        letters.send(candidate.getName());
    }
}
