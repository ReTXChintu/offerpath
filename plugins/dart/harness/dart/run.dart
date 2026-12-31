// The program one check run starts (harness/index.mjs copies it into the
// run's folder, next to lab.dart, the step's checks.dart and the learner's
// main.dart). Its arguments: the run's marker id and the time limit of one
// check in milliseconds.
import 'checks.dart' as step;
import 'lab.dart';

Future<void> main(List<String> args) => runChecks(step.checks, args);
