import java.util.List;
import java.util.Map;
import java.util.Objects;

class Roles {
    static boolean sameRole(String a, String b) {
        return Objects.equals(a, b);
    }

    static int count(List<Integer> ids, Integer wanted) {
        int n = 0;
        for (Integer id : ids) {
            if (id != null && id.equals(wanted)) n++;
        }
        return n;
    }

    static int visits(Map<String, Integer> byUser, String user) {
        return byUser.getOrDefault(user, 0);
    }
}
