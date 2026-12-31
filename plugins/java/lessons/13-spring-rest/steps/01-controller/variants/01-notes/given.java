package app;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.stereotype.Component;

@SpringBootApplication
class App {}

record Note(long id, String text, boolean pinned) {}

@Component
class NoteStore {
    private final Map<Long, Note> notes = new ConcurrentSkipListMap<>();
    private final AtomicLong ids = new AtomicLong();

    List<Note> all() {
        return List.copyOf(notes.values());
    }

    Optional<Note> find(long id) {
        return Optional.ofNullable(notes.get(id));
    }

    Note add(String text) {
        Note note = new Note(ids.incrementAndGet(), text, false);
        notes.put(note.id(), note);
        return note;
    }

    /** True when there is such a note. */
    boolean pin(long id) {
        return notes.computeIfPresent(id, (key, note) -> new Note(key, note.text(), true)) != null;
    }
}
