import { NextResponse } from 'next/server';
import { getManagerStatusAccess, hubRequest } from '../../../hub-session';
import { agents } from '../../../agent-ports';

export const dynamic = 'force-dynamic';

async function probe(url: URL | string) {
  try {
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3500) });
    return response.ok ? await response.json() : undefined;
  } catch {
    return undefined;
  }
}

async function ollamaStatus() {
  const model = process.env.DEFAULT_LLM_MODEL || 'qwen3:4b-instruct';
  const origin = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const tags = URL.canParse(origin) ? await probe(new URL('/api/tags', origin)) : undefined;
  const online = Array.isArray(tags?.models);
  return { online, model, available: online && tags.models.some((tag: { name?: string; model?: string }) =>
    (tag?.name ?? tag?.model) === model) };
}

async function databaseStatus() {
  try {
    const response = await hubRequest('databases');
    if (response.ok) {
      const result = await response.json();
      return { jarvis: result.jarvis === true, postgres: result.postgres === true, db1: result.db1 === true, db2: result.db2 === true };
    }
  } catch { /* A failed API request cannot confirm either connection. */ }
  return { jarvis: null, postgres: null, db1: null, db2: null };
}

async function latestDb1Analysis() {
  try {
    const response = await hubRequest('db1-analysis');
    if (response.ok) return await response.json();
  } catch { /* The database cards remain available without a saved analysis. */ }
  return null;
}

async function activeAgentRegistry() {
  try {
    const response = await hubRequest('active-agents');
    if (response.ok) return await response.json();
  } catch { /* Service status can still be shown when the registry is unavailable. */ }
  return null;
}

export async function GET(request: Request) {
  const access = await getManagerStatusAccess(request.headers.get('x-kiswire-manager-status'));
  if (!access) {
    return new NextResponse(null, { status: 403 });
  }

  const [ollama, agentStatuses, databases, db1Analysis, activeAgents] = await Promise.all([
    ollamaStatus(),
    Promise.all(agents.map(async ({ port }) => ({
      port,
      online: (await probe(`http://127.0.0.1:${port}/api/agent/health`))?.port === port,
    }))),
    databaseStatus(),
    access.db1Analysis ? latestDb1Analysis() : undefined,
    activeAgentRegistry(),
  ]);

  return NextResponse.json({ ollama, agents: agentStatuses, databases, db1Analysis, activeAgents }, { headers: { 'Cache-Control': 'no-store' } });
}
