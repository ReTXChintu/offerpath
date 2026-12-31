package lab;

import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.json.JsonMapper;

/**
 * The long-running runner: one JSON job per line on stdin, one answer per line
 * on stdout ("@@LAB@@" + JSON). See harness/services.mjs for the other end.
 */
public final class Main {
    private Main() {}

    private static final PrintStream PROTOCOL = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
    private static final JsonMapper JSON = Spring.JSON;

    public static void main(String[] args) throws Exception {
        BufferedReader in = new BufferedReader(new InputStreamReader(new FileInputStream(FileDescriptor.in), StandardCharsets.UTF_8));
        Out.capture();
        long started = System.nanoTime();
        warm();
        send(Map.of("ready", true, "pid", ProcessHandle.current().pid(), "warmupMs", (System.nanoTime() - started) / 1_000_000));
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isBlank()) continue;
            long t = System.nanoTime();
            Map<String, Object> answer = new LinkedHashMap<>();
            try {
                Jobs.Job job = JSON.readValue(line, Jobs.Job.class);
                answer.put("id", job.id());
                if ("warm-spring".equals(job.action())) Warm.spring();
                else answer.put("result", Jobs.run(job));
            } catch (Throwable e) {
                answer.put("result", Map.of("error", "The Java runner failed: " + Describe.full(e)));
                if (e instanceof VirtualMachineError) Jobs.poisoned = true;
            }
            answer.put("durationMs", (System.nanoTime() - t) / 1_000_000);
            answer.put("memory", memory());
            // Spring keeps some of every application it ever started: begin again before it is too much.
            boolean full = usedMetaspace() > MAX_METASPACE;
            if (Jobs.poisoned) answer.put("poisoned", true);
            if (full) answer.put("full", true);
            send(answer);
            if (Jobs.poisoned || full) Runtime.getRuntime().halt(3);
        }
        Runtime.getRuntime().halt(0);
    }

    /** The pack build's training run (deps/build-pack.mjs) is slow and keeps every class: no limits there. */
    static final boolean TRAINING = Boolean.getBoolean("lab.training");

    private static final long MAX_METASPACE = TRAINING ? Long.MAX_VALUE : 260L << 20;

    private static long usedMetaspace() {
        return ManagementFactory.getMemoryPoolMXBeans().stream()
                .filter(p -> p.getName().equals("Metaspace"))
                .mapToLong(p -> p.getUsage().getUsed())
                .sum();
    }

    private static Map<String, Long> memory() {
        Runtime r = Runtime.getRuntime();
        return Map.of("heapMb", (r.totalMemory() - r.freeMemory()) >> 20, "heapSizeMb", r.totalMemory() >> 20, "metaspaceMb", usedMetaspace() >> 20);
    }

    private static void warm() {
        Jobs.run(new Jobs.Job(
                "warm", "check", "import java.util.*; class A { static int f(List<Integer> l) { return l.stream().mapToInt(i -> i).sum(); } }",
                Map.of(), "import java.util.*; import lab.*; class Checks { @Check(\"a\") void a() { Expect.equal(3, A.f(List.of(1, 2)), \"x\"); } }",
                Map.of(), null, List.of(), 5000));
        Out.clear();
    }

    private static void send(Map<String, Object> message) {
        PROTOCOL.println("@@LAB@@" + JSON.writeValueAsString(message));
    }
}
