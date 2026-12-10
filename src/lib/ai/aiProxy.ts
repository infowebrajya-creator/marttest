import { getSupabaseClient } from '../supabase';

export interface AiProxyRequest {
  provider: 'gemini' | 'openai';
  model?: string;
  payload: Record<string, unknown>;
}

/**
 * Invokes the server-side Supabase Edge Function `ai-proxy` so API keys remain on the server.
 * Returns null if Supabase is unconfigured or the Edge Function is not yet deployed.
 */
export async function invokeAiProxy(req: AiProxyRequest): Promise<any | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  try {
    const { data, error } = await client.functions.invoke('ai-proxy', {
      body: req,
    });
    if (error || !data || data.error) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}
