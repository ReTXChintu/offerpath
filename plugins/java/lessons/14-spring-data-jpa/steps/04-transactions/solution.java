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

    private final Hiring hiring;

    HiringService(Hiring hiring) {
        this.hiring = hiring;
    }

    public int hireAll(List<Long> ids) {
        int hired = 0;
        for (Long id : ids) {
            try {
                hiring.hire(id);
                hired++;
            } catch (Exception e) {
                log.warn("Candidate {} was not hired: {}", id, e.getMessage());
            }
        }
        return hired;
    }
}

/** One candidate, one transaction: called from another bean, so it goes through the proxy. */
@Service
class Hiring {
    private final CandidateRepository candidates;
    private final JobRepository jobs;
    private final Letters letters;

    Hiring(CandidateRepository candidates, JobRepository jobs, Letters letters) {
        this.candidates = candidates;
        this.jobs = jobs;
        this.letters = letters;
    }

    @Transactional(rollbackFor = Exception.class)
    public void hire(long id) throws LetterException {
        Candidate candidate = candidates.findById(id).orElseThrow();
        candidate.hire();
        Job job = jobs.findById(candidate.getJobId()).orElseThrow();
        job.close();
        letters.send(candidate.getName());
    }
}
