// Given:
//   interface Pool { Connection open(String name); }
//   interface Connection extends AutoCloseable { List<String> rows(); void write(String row); void close(); }

class Export {
    static int copy(Pool pool) {
        Connection from = pool.open("read");
        Connection to = pool.open("write");
        int count = 0;
        for (String row : from.rows()) {
            to.write(row);
            count++;
        }
        from.close();
        to.close();
        return count;
    }
}
