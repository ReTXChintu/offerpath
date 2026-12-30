/**
 * The page reader as one script for a browser driven from Node
 * (`plugins:verify`, the tests): `createBrowserPageHost` in `node.ts` serves
 * it to its own blank page, which then reads learner pages exactly as the app does.
 */
import { PageReader } from './reader';

(globalThis as unknown as { __offerpathPage: PageReader }).__offerpathPage = new PageReader(
  document,
);
