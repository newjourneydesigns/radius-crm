import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

type SupabaseWebSocketTransport = typeof globalThis.WebSocket;
const websocketTransport = WebSocket as unknown as SupabaseWebSocketTransport;

export function createServiceSupabaseClient(options?: { noStore?: boolean }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error('Missing Supabase service credentials');
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    realtime: {
      transport: websocketTransport,
    },
    // Next.js instruments global fetch and caches GET responses by URL, so a
    // service read can return stale rows (e.g. an empty roster cached from
    // before positions were assigned). `noStore` forces every query to bypass
    // that cache — use it for reads of admin-mutable config that must be fresh.
    ...(options?.noStore
      ? { global: { fetch: (input: any, init: any) => fetch(input, { ...init, cache: 'no-store' }) } }
      : {}),
  });
}

export function createAnonSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error('Missing Supabase anon credentials');
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    realtime: {
      transport: websocketTransport,
    },
  });
}

export async function getUserFromAuthHeader(request: Request) {
  const authHeader = request.headers.get('authorization');
  const token = authHeader?.replace(/^Bearer\s+/i, '');

  if (!token) return null;

  const supabase = createAnonSupabaseClient();
  const { data, error } = await supabase.auth.getUser(token);

  if (error || !data.user) return null;
  return data.user;
}

/**
 * Resolves the caller from the request's Bearer token and returns a Supabase
 * client that acts as that user, so RLS policies apply to the signed-in user
 * rather than the anonymous role. Returns a ready 401 response when there is
 * no valid session.
 */
export async function getRequestUserClient(
  request: Request
): Promise<
  | { user: NonNullable<Awaited<ReturnType<typeof getUserFromAuthHeader>>>; supabase: SupabaseClient; response?: undefined }
  | { response: Response; user?: undefined; supabase?: undefined }
> {
  const user = await getUserFromAuthHeader(request);
  if (!user) {
    return { response: Response.json({ error: 'Not signed in' }, { status: 401 }) };
  }

  const token = request.headers.get('authorization')!.replace(/^Bearer\s+/i, '');
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
      realtime: { transport: websocketTransport },
    }
  );

  return { user, supabase };
}
