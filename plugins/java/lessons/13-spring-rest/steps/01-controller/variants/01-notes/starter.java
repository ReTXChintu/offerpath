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

// TODO: NoteController
