import type { PageHost } from '../dom/ops';

import type { TailwindCompiler } from './compile';

/** A page host that compiles a page's Tailwind before it opens it. */
export function withTailwind(page: PageHost, compile: TailwindCompiler): PageHost {
  return {
    async open(source) {
      const made = await compile(source);
      if (made.error) return { error: made.error, unknown: [], css: '' };
      await page.open({ ...source, css: made.css, compiled: true });
      return { unknown: made.unknown, css: made.css };
    },
    call: (op, args) => page.call(op, args),
    close: () => page.close(),
  };
}
