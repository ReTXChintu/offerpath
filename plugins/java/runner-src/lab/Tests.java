package lab;

import static org.junit.platform.engine.discovery.DiscoverySelectors.selectClass;

import java.util.List;
import org.junit.platform.engine.TestExecutionResult;
import org.junit.platform.engine.support.descriptor.MethodSource;
import org.junit.platform.launcher.Launcher;
import org.junit.platform.launcher.LauncherDiscoveryRequest;
import org.junit.platform.launcher.TestExecutionListener;
import org.junit.platform.launcher.TestIdentifier;
import org.junit.platform.launcher.core.LauncherConfig;
import org.junit.platform.launcher.core.LauncherDiscoveryRequestBuilder;
import org.junit.platform.launcher.core.LauncherFactory;

/** The learner's JUnit tests, run by the real JUnit Platform. */
final class Tests {
    private Tests() {}

    /** The outcome of the run as a whole when it was stopped (harness/index.mjs knows the name). */
    static final String FINISH = "Your tests finish";

    record Outcome(String name, boolean ok, String message) {}

    static void run(LabLoader loader, List<Outcome> out) throws ClassNotFoundException {
        LauncherDiscoveryRequestBuilder b = LauncherDiscoveryRequestBuilder.request()
                .configurationParameter("junit.jupiter.execution.parallel.enabled", "false");
        for (String name : loader.names().stream().sorted().toList())
            if (!name.contains("$")) b.selectors(selectClass(Class.forName(name, false, loader)));
        LauncherDiscoveryRequest request = b.build();
        Launcher launcher = LauncherFactory.create(LauncherConfig.builder()
                .enableLauncherSessionListenerAutoRegistration(false)
                .build());
        launcher.execute(request, new TestExecutionListener() {
            @Override
            public void executionFinished(TestIdentifier id, TestExecutionResult result) {
                Throwable t = result.getThrowable().orElse(null);
                boolean failed = result.getStatus() != TestExecutionResult.Status.SUCCESSFUL;
                if (id.isTest() || failed) out.add(new Outcome(name(id), !failed, t == null ? null : message(t)));
            }

            @Override
            public void executionSkipped(TestIdentifier id, String reason) {}
        });
    }

    private static String message(Throwable t) {
        String start = Spring.failure(t);
        if (start != null) return start;
        if (t instanceof AssertionError && t.getMessage() != null) return Expect.cut(t.getMessage().strip(), 700) + Describe.where(t);
        return Describe.full(t);
    }

    /** "rejectsNegative" or "rejectsNegative [2] -5". */
    private static String name(TestIdentifier id) {
        String method = id.getSource()
                .filter(MethodSource.class::isInstance)
                .map(s -> ((MethodSource) s).getMethodName())
                .orElse("");
        String shown = id.getDisplayName().replaceAll("\\(.*\\)$", "");
        return method.isEmpty() || shown.equals(method) ? shown : method + " " + shown;
    }
}
