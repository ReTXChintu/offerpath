import java.util.List;
import java.util.Map;

class Roles {
    static boolean sameRole(String a, String b) {
        return a == b;
    }

    static int count(List<Integer> ids, Integer wanted) {
        int n = 0;
        for (Integer id : ids) {
            if (id == wanted) n++;
        }
        return n;
    }

    static int visits(Map<String, Integer> byUser, String user) {
        return byUser.get(user);
    }
}
