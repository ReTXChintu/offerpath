import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.Optional;

// Given: interface FileSource { String read(String path) throws IOException; }

class ResumeException extends RuntimeException {
    ResumeException(String message, Throwable cause) {
        super(message, cause);
    }
}

class ResumeStore {
    private final FileSource files;

    ResumeStore(FileSource files) {
        this.files = files;
    }

    Optional<String> load(long id) {
        try {
            return Optional.of(files.read("resumes/" + id + ".txt"));
        } catch (FileNotFoundException e) {
            return Optional.empty();
        } catch (IOException e) {
            throw new ResumeException("Can't load resume " + id, e);
        }
    }
}
