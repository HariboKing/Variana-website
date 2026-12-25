import html from './dist/portal.html';
import csp from './dist/csp.txt';
import {createPortalWorker} from './worker-core.mjs';
export default createPortalWorker({html,csp:csp.trim()});
