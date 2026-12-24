// node:vm for QuickJS: the playground compiles the learner's code with
// vm.Script and runs it with runInThisContext. QuickJS is already the sandbox,
// so an indirect eval does the same.
export class Script {
  constructor(source, options = {}) {
    this.filename = options.filename ?? 'script.js';
    try {
      this.fn = (0, eval)(source);
    } catch (e) {
      // QuickJS puts the line in the stack as "<eval>:N"; name the file as Node would.
      if (e && typeof e.stack === 'string') {
        e.stack = e.stack.replace(/<(eval|input)>:(\d+)/g, `${this.filename}:$2`);
      }
      throw e;
    }
  }
  runInThisContext() {
    return this.fn;
  }
}

export default { Script };
