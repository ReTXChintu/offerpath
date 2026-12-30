/**
 * The page reader as one script for a browser driven from Node
 * (`plugins:verify`, the tests): `createBrowserPageHost` in `node.ts` serves
 * it to its own blank page, which then reads learner pages exactly as the app does.
 */
import { guardPreviewDocument } from './preview';
import { PageReader } from './reader';

const scope = globalThis as unknown as {
  __offerpathPage: PageReader;
  __offerpathGuard: typeof guardPreviewDocument;
};
scope.__offerpathPage = new PageReader(document);
// The preview's guard, so the tests can try a preview frame in the same browser.
scope.__offerpathGuard = guardPreviewDocument;
