import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.Optional;

// Given: interface FileSource { String read(String path) throws IOException; }

class ResumeException extends Exception {
}

class ResumeStore {
    private final FileSource files;

    ResumeStore(FileSource files) {
        this.files = files;
    }

    Optional<String> load(long id) {
        try {
            return Optional.of(files.read("resumes/" + id + ".txt"));
        } catch (Exception e) {
            return null;
        }
    }
}
