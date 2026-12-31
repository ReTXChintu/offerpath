import java.io.IOException;

interface FileSource {
    /** FileNotFoundException when there is no such file, another IOException for other trouble. */
    String read(String path) throws IOException;
}
