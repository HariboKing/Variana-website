import { createApplication } from './app.mjs';
import { verifyAccess } from './auth.mjs';
import { CaseStore } from './store.mjs';

export default {
  fetch(request, env, ctx) {
    const task = createApplication({
      env, store: new CaseStore(env.DB),
      authenticate: req => verifyAccess(req, env),
      assets: req => env.ASSETS.fetch(req),
    })(request);
    // Continue registration even if the submitting browser disconnects.
    ctx.waitUntil(task.then(() => undefined));
    return task;
  },
};
