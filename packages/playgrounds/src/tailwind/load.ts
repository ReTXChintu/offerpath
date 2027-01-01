/**
 * Loads Tailwind's compiler and its style sheets (about 330 KB of JavaScript
 * and text). Only imported on demand, by the Tailwind worker and by Node, so
 * no other plugin and no app start pays for it.
 */
import { compile } from 'tailwindcss';
import index from 'tailwindcss/index.css?raw';
import preflight from 'tailwindcss/preflight.css?raw';
import theme from 'tailwindcss/theme.css?raw';
import utilities from 'tailwindcss/utilities.css?raw';

import { createTailwindCompiler, type TailwindModule } from './compile';

export const compileTailwind = createTailwindCompiler({ compile } as unknown as TailwindModule, {
  index,
  theme,
  preflight,
  utilities,
});
