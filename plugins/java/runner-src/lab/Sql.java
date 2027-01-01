package lab;

import java.util.ArrayList;
import java.util.List;
import org.hibernate.resource.jdbc.spi.StatementInspector;

/** Every SQL statement Hibernate sends, so a check can count them. */
public final class Sql implements StatementInspector {
    private static final List<String> SENT = new ArrayList<>();

    @Override
    public String inspect(String sql) {
        synchronized (SENT) {
            SENT.add(sql);
        }
        return sql;
    }

    static void clear() {
        synchronized (SENT) {
            SENT.clear();
        }
    }

    /** What the code sends to the database, without the lines about ids and the schema. */
    public static List<String> during(Expect.Code code) throws Throwable {
        clear();
        code.run();
        synchronized (SENT) {
            return SENT.stream().filter(s -> !s.contains("next value for")).toList();
        }
    }

    /** The statements for a message, shortened. */
    public static String list(List<String> sql) {
        StringBuilder b = new StringBuilder();
        for (String s : sql.subList(0, Math.min(sql.size(), 6))) b.append("\n  ").append(Expect.cut(s, 200));
        if (sql.size() > 6) b.append("\n  … and ").append(sql.size() - 6).append(" more");
        return b.toString();
    }
}
