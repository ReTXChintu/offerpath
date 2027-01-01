import java.util.HashMap;
import java.util.Map;

class LoginLimiter {
    private final int max;
    private final Runnable pause;
    private final Map<String, Integer> tries = new HashMap<>();

    LoginLimiter(int max, Runnable pause) {
        this.max = max;
        this.pause = pause;
    }

    synchronized boolean allow(String user) {
        int used = tries.getOrDefault(user, 0);
        if (used >= max) return false;
        pause.run();
        tries.put(user, used + 1);
        return true;
    }

    synchronized int used(String user) {
        return tries.getOrDefault(user, 0);
    }
}
