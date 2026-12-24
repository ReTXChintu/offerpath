// All hidden checks, keyed by lesson id (the file name without the number).
import { clientSpecs } from './client.js';
import { serverSpecs } from './server.js';
import { customSpecs } from './custom.js';

export const specs = { ...clientSpecs, ...serverSpecs, ...customSpecs };
