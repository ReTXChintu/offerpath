package lab;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.lang.model.element.Modifier;
import javax.lang.model.element.NestingKind;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.FileObject;
import javax.tools.ForwardingJavaFileManager;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileManager;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.StandardLocation;
import javax.tools.ToolProvider;

/** javac in this process, from strings to class bytes. The jars it has read stay open between jobs. */
final class Compiler {
    private Compiler() {}

    record Problem(String file, long line, String message) {}

    record Result(Map<String, byte[]> classes, List<Problem> errors, List<Problem> warnings) {
        boolean ok() {
            return errors.isEmpty();
        }
    }

    private static final JavaCompiler JAVAC = ToolProvider.getSystemJavaCompiler();
    private static final Map<Boolean, StandardJavaFileManager> FILES = new HashMap<>();

    /** The jars a plain Java step sees: without Spring on it, `import org.spring…` is a compile error there. */
    private static final List<String> PLAIN =
            List.of("lab-runner", "junit-", "mockito-", "assertj-", "opentest4j", "apiguardian", "jspecify");

    private static StandardJavaFileManager files(boolean spring) {
        return FILES.computeIfAbsent(spring, s -> {
            StandardJavaFileManager fm = JAVAC.getStandardFileManager(null, Locale.ENGLISH, StandardCharsets.UTF_8);
            List<File> cp = Arrays.stream(System.getProperty("java.class.path").split(File.pathSeparator))
                    .map(File::new)
                    .filter(f -> s || PLAIN.stream().anyMatch(p -> f.getName().startsWith(p)))
                    .toList();
            try {
                fm.setLocation(StandardLocation.CLASS_PATH, cp);
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
            return fm;
        });
    }

    static synchronized Result compile(Map<String, String> sources, boolean spring) {
        DiagnosticCollector<JavaFileObject> found = new DiagnosticCollector<>();
        Memory memory = new Memory(files(spring));
        List<Source> units = new ArrayList<>();
        sources.forEach((name, text) -> units.add(new Source(name, text)));
        List<String> options = List.of(
                "-proc:none", "-parameters", "-g", "-Xlint:unchecked,rawtypes,fallthrough,divzero,cast,finally,empty", "-Xdiags:compact", "-Xmaxerrs", "20");
        boolean ok;
        try {
            ok = JAVAC.getTask(null, memory, found, options, null, units).call();
        } catch (RuntimeException e) {
            return new Result(Map.of(), List.of(new Problem(Describe.MAIN, 0, "javac stopped: " + e)), List.of());
        }
        List<Problem> errors = new ArrayList<>();
        List<Problem> warnings = new ArrayList<>();
        for (Diagnostic<? extends JavaFileObject> d : found.getDiagnostics()) {
            Problem p = new Problem(
                    d.getSource() instanceof Source s ? s.file : "", d.getLineNumber(), tidy(d.getMessage(Locale.ENGLISH)));
            if (d.getKind() == Diagnostic.Kind.ERROR) errors.add(p);
            else if (d.getKind() == Diagnostic.Kind.WARNING || d.getKind() == Diagnostic.Kind.MANDATORY_WARNING) warnings.add(p);
        }
        if (!ok && errors.isEmpty()) errors.add(new Problem(Describe.MAIN, 0, "The code does not compile."));
        Map<String, byte[]> classes = new HashMap<>();
        memory.out.forEach((name, bytes) -> classes.put(name, bytes.toByteArray()));
        return new Result(classes, errors, warnings);
    }

    /** "cannot find symbol\n  symbol:   method foo()\n  location: class Bar" on one line. */
    private static String tidy(String m) {
        return Expect.cut(String.join("; ", Arrays.stream(m.split("\\R")).map(l -> l.strip().replaceAll("\\s+", " ").replaceAll(";$", "")).toList()), 400);
    }

    private static final class Source extends SimpleJavaFileObject {
        final String file;
        private final String text;

        Source(String file, String text) {
            super(URI.create("string:///" + file), Kind.SOURCE);
            this.file = file;
            this.text = text;
        }

        @Override
        public CharSequence getCharContent(boolean ignoreEncodingErrors) {
            return text;
        }

        /** One editor holds every class of a step, so public classes needn't match a file name here. */
        @Override
        public boolean isNameCompatible(String simpleName, Kind kind) {
            return !simpleName.endsWith("-info");
        }

        @Override
        public NestingKind getNestingKind() {
            return null;
        }

        @Override
        public Modifier getAccessLevel() {
            return null;
        }
    }

    private static final class Memory extends ForwardingJavaFileManager<JavaFileManager> {
        final Map<String, ByteArrayOutputStream> out = new LinkedHashMap<>();

        Memory(JavaFileManager fm) {
            super(fm);
        }

        @Override
        public JavaFileObject getJavaFileForOutput(Location location, String name, JavaFileObject.Kind kind, FileObject sibling) {
            return new SimpleJavaFileObject(URI.create("mem:///" + name.replace('.', '/') + ".class"), kind) {
                @Override
                public OutputStream openOutputStream() {
                    ByteArrayOutputStream b = new ByteArrayOutputStream();
                    out.put(name, b);
                    return b;
                }
            };
        }
    }
}
