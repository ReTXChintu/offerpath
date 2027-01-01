package lab;

import java.net.MalformedURLException;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.file.Path;
import java.util.Map;

/**
 * One job's classes, from memory. A Spring step also has them (and its
 * application.properties) in a folder, because component scanning and the
 * configuration files are found as resources.
 */
final class LabLoader extends URLClassLoader {
    private final Map<String, byte[]> classes;

    LabLoader(Map<String, byte[]> classes, Path folder) {
        super(folder == null ? new URL[0] : new URL[] {url(folder)}, LabLoader.class.getClassLoader());
        this.classes = classes;
    }

    private static URL url(Path folder) {
        try {
            return folder.toUri().toURL();
        } catch (MalformedURLException e) {
            throw new IllegalArgumentException(e);
        }
    }

    byte[] bytes(String name) {
        return classes.get(name);
    }

    /** The full name of the top-level class with this simple name, in whatever package the step uses. */
    String classesNamed(String simple) {
        return classes.keySet().stream()
                .filter(n -> n.equals(simple) || n.endsWith("." + simple))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("The step has no class " + simple + "."));
    }

    /** Every class of the job. */
    java.util.Set<String> names() {
        return classes.keySet();
    }

    @Override
    protected Class<?> findClass(String name) throws ClassNotFoundException {
        byte[] b = classes.get(name);
        if (b == null) throw new ClassNotFoundException(name);
        return defineClass(name, b, 0, b.length);
    }
}
