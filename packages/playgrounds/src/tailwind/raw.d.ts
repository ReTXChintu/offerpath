/** A style sheet's text, put into the build by tsup.config.ts (Vite and Vitest know `?raw` themselves). */
declare module '*.css?raw' {
  const text: string;
  export default text;
}
