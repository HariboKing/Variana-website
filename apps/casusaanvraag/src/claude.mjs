function positiveInt(value, name) {
  if (!/^[1-9]\d*$/.test(value || '') || !Number.isSafeInteger(Number(value))) throw new Error(name);
  return Number(value);
}
export function sessionConfig(env, mode) {
  const version = mode === 'mock' ? 1 : positiveInt(env.ANTHROPIC_AGENT_VERSION, 'agent_version');
  const agentId = env.ANTHROPIC_AGENT_ID;
  const environmentId = env.ANTHROPIC_ENVIRONMENT_ID;
  const vaultIds = String(env.ANTHROPIC_VAULT_IDS || '').split(',').map(v => v.trim()).filter(Boolean);
  if (!/^agent_[A-Za-z0-9]+$/.test(agentId || '') || !/^env_[A-Za-z0-9]+$/.test(environmentId || '') ||
    !vaultIds.length || vaultIds.some(v => !/^vlt_[A-Za-z0-9]+$/.test(v))) throw new Error('agent_config');
  if (mode === 'live' && !env.ANTHROPIC_API_KEY?.trim()) throw new Error('api_key');
  if (env.ANTHROPIC_WORKSPACE_ID && !/^wrkspc_[A-Za-z0-9]+$/.test(env.ANTHROPIC_WORKSPACE_ID)) throw new Error('workspace_config');
  const budget = env.VARIANA_CASE_BUDGET_CENTS?.trim();
  if (budget) positiveInt(budget, 'budget_config');
  return { version, agentId, environmentId, vaultIds, budget };
}
export function sessionBody(config, title, description, reference) {
  return {
    agent: { type: 'agent', id: config.agentId, version: config.version },
    environment_id: config.environmentId, vault_ids: config.vaultIds, title,
    initial_events: [{ type: 'user.message', content: [{ type: 'text', text: description }] }],
    metadata: { portal_request_id: reference },
    ...(config.budget ? { budget: { type: 'limit', max_list_cost: { amount: config.budget, currency: 'USD' } } } : {}),
  };
}
export async function createSession(env, body, transport = fetch) {
  const headers = {
    Authorization: `Bearer ${env.ANTHROPIC_API_KEY}`,
    'Content-Type': 'application/json', 'anthropic-version': '2026-10-21',
    'anthropic-beta': 'managed-agents-2026-04-01',
  };
  if (env.ANTHROPIC_WORKSPACE_ID) headers['anthropic-workspace-id'] = env.ANTHROPIC_WORKSPACE_ID;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let requestId = null;
  try {
    // Deliberately no SDK retry, redirect follow, or second POST after uncertainty.
    const response = await transport('https://api.anthropic.com/v1/sessions', {
      method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal, redirect: 'error',
    });
    const rawId = response.headers.get('request-id');
    requestId = /^[a-zA-Z0-9_-]{1,160}$/.test(rawId || '') ? rawId : null;
    if (!response.ok) {
      const definiteRejection = [400,401,403,404,413,422,429].includes(response.status);
      return { status: definiteRejection ? 'rejected' : 'uncertain', sessionId: null, requestId };
    }
    const data = await response.json();
    if (typeof data?.id !== 'string' || !/^sesn_[A-Za-z0-9]+$/.test(data.id)) return { status: 'uncertain', sessionId: null, requestId };
    return { status: 'started', sessionId: data.id, requestId };
  } catch { return { status: 'uncertain', sessionId: null, requestId }; }
  finally { clearTimeout(timer); }
}
