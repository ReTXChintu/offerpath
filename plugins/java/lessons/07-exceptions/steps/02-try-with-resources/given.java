import java.util.List;

interface Connection extends AutoCloseable {
    List<String> rows();

    void write(String row);

    @Override
    void close();
}

interface Pool {
    Connection open(String name);
}
