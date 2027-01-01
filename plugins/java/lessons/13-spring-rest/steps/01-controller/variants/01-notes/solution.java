package app;

import java.net.URI;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

// Given: record Note(long id, String text, boolean pinned)
//        bean NoteStore: List<Note> all(); Optional<Note> find(long id);
//                        Note add(String text); boolean pin(long id)

record NewNote(String text) {}

@RestController
@RequestMapping("/notes")
class NoteController {
    private final NoteStore store;

    NoteController(NoteStore store) {
        this.store = store;
    }

    @GetMapping
    List<Note> list(@RequestParam(required = false) Boolean pinned) {
        return store.all().stream().filter(note -> pinned == null || note.pinned() == pinned).toList();
    }

    @GetMapping("/{id}")
    ResponseEntity<Note> one(@PathVariable long id) {
        return ResponseEntity.of(store.find(id));
    }

    @PostMapping
    ResponseEntity<Note> add(@RequestBody NewNote body) {
        Note note = store.add(body.text());
        return ResponseEntity.created(URI.create("/notes/" + note.id())).body(note);
    }

    @PutMapping("/{id}/pin")
    ResponseEntity<Void> pin(@PathVariable long id) {
        return store.pin(id) ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
