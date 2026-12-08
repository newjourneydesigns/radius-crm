// Fake credentials so modules that read env at import time load cleanly.
// Network clients are mocked in each test; nothing here reaches a real service.
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test-service-role-key';
process.env.LEADER_SESSION_SECRET ||= 'test-secret-that-is-at-least-32-characters-long';
