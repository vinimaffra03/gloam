export function supabaseCookieOptions(nodeEnvironment = process.env.NODE_ENV) {
  return {
    sameSite: 'lax' as const,
    secure: nodeEnvironment === 'production',
  };
}
