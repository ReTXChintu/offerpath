package lab;

import java.lang.classfile.ClassFile;
import java.lang.classfile.ClassHierarchyResolver;
import java.lang.classfile.ClassTransform;
import java.lang.classfile.CodeBuilder;
import java.lang.classfile.CodeElement;
import java.lang.classfile.CodeTransform;
import java.lang.classfile.Label;
import java.lang.classfile.instruction.BranchInstruction;
import java.lang.classfile.instruction.InvokeInstruction;
import java.lang.classfile.instruction.LabelTarget;
import java.lang.classfile.instruction.LookupSwitchInstruction;
import java.lang.classfile.instruction.TableSwitchInstruction;
import java.lang.constant.ClassDesc;
import java.lang.constant.ConstantDescs;
import java.lang.constant.MethodTypeDesc;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * Puts Guard.tick() at the start of every method and before every jump back
 * in the learner's classes, and sends System.exit to Guard.exit. Nothing else
 * of the code changes, line numbers included.
 */
final class Rewriter {
    private Rewriter() {}

    private static final ClassDesc GUARD = ClassDesc.of("lab.Guard");
    private static final MethodTypeDesc TICK = MethodTypeDesc.of(ConstantDescs.CD_void);
    private static final MethodTypeDesc EXIT = MethodTypeDesc.of(ConstantDescs.CD_void, ConstantDescs.CD_int);
    private static final MethodTypeDesc RUNTIME_EXIT =
            MethodTypeDesc.of(ConstantDescs.CD_void, ClassDesc.of("java.lang.Runtime"), ConstantDescs.CD_int);

    static Map<String, byte[]> all(Map<String, byte[]> classes, ClassLoader libraries) {
        ClassHierarchyResolver mine = ClassHierarchyResolver.ofResourceParsing(desc -> {
            String d = desc.descriptorString();
            byte[] b = classes.get(d.substring(1, d.length() - 1).replace('/', '.'));
            return b == null ? null : new java.io.ByteArrayInputStream(b);
        });
        ClassFile cf = ClassFile.of(ClassFile.ClassHierarchyResolverOption.of(
                mine.orElse(ClassHierarchyResolver.ofResourceParsing(libraries)).orElse(ClassHierarchyResolver.defaultResolver())));
        Map<String, byte[]> out = new HashMap<>();
        classes.forEach((name, bytes) -> out.put(
                name,
                cf.transformClass(cf.parse(bytes), ClassTransform.transformingMethodBodies(CodeTransform.ofStateful(Ticks::new)))));
        return out;
    }

    private static final class Ticks implements CodeTransform {
        private final Set<Label> seen = new HashSet<>();

        @Override
        public void atStart(CodeBuilder b) {
            b.invokestatic(GUARD, "tick", TICK);
        }

        @Override
        public void accept(CodeBuilder b, CodeElement e) {
            switch (e) {
                case LabelTarget l -> seen.add(l.label());
                case BranchInstruction j when seen.contains(j.target()) -> b.invokestatic(GUARD, "tick", TICK);
                case TableSwitchInstruction s
                        when seen.contains(s.defaultTarget()) || s.cases().stream().anyMatch(c -> seen.contains(c.target())) ->
                        b.invokestatic(GUARD, "tick", TICK);
                case LookupSwitchInstruction s
                        when seen.contains(s.defaultTarget()) || s.cases().stream().anyMatch(c -> seen.contains(c.target())) ->
                        b.invokestatic(GUARD, "tick", TICK);
                case InvokeInstruction i when exits(i) -> {
                    if (i.owner().asInternalName().equals("java/lang/System")) b.invokestatic(GUARD, "exit", EXIT);
                    else b.invokestatic(GUARD, "exit", RUNTIME_EXIT);
                    return;
                }
                default -> {}
            }
            b.with(e);
        }

        private static boolean exits(InvokeInstruction i) {
            String owner = i.owner().asInternalName();
            String name = i.name().stringValue();
            return (owner.equals("java/lang/System") && name.equals("exit"))
                    || (owner.equals("java/lang/Runtime") && (name.equals("exit") || name.equals("halt")));
        }
    }
}
