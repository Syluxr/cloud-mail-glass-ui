const ROUTES: Record<string, readonly string[]> = {
  '/login': ['POST'],
  '/logout': ['DELETE'],
  '/my/loginUserInfo': ['GET'],
  '/email/list': ['GET'],
  '/email/latest': ['GET'],
  '/email/delete': ['DELETE'],
  '/email/send': ['POST'],
  '/email/read': ['PUT'],
  '/star/add': ['POST'],
  '/star/cancel': ['DELETE'],
  '/account/list': ['GET'],
  '/analysis/echarts': ['GET'],
  '/user/list': ['GET'],
  '/allEmail/list': ['GET'],
  '/setting/set': ['PUT'],
  '/setting/query': ['GET'],
};

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function getUpstreamPath(pathname: string, method: string): string | null {
  if (!pathname.startsWith('/api/') || pathname.includes('%') || pathname.includes('\\')) return null;
  const path = pathname.slice(4);
  if (path.includes('//') || !ROUTES[path]?.includes(method.toUpperCase())) return null;
  return path;
}

export function resolveBackendUrl(base: string, path: string): string {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error('Backend URL must be an absolute HTTPS URL.');
  }
  const apiPath = url.pathname.replace(/\/+$/, '');
  if (url.protocol !== 'https:') throw new Error('Backend URL must use HTTPS.');
  if (url.username || url.password || url.search || url.hash || apiPath !== '/api') {
    throw new Error('Backend URL must be a clean HTTPS base ending in /api.');
  }
  if (!path.startsWith('/') || path.includes('..') || path.includes('?') || path.includes('#')) {
    throw new Error('Invalid upstream API path.');
  }
  return `${url.origin}${apiPath}${path}`;
}

export function isSameOriginMutation(method: string, requestOrigin: string | null, origin: string): boolean {
  if (!MUTATION_METHODS.has(method.toUpperCase())) return true;
  return requestOrigin !== null && requestOrigin === origin;
}

export function sessionCookie(token: string): string {
  return `__Host-cloud_mail_session=${encodeURIComponent(token)}; Path=/; Secure; HttpOnly; SameSite=Strict`;
}

export function readSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [rawName, ...rawValue] = part.trim().split('=');
    if (rawName !== '__Host-cloud_mail_session') continue;
    try {
      return decodeURIComponent(rawValue.join('='));
    } catch {
      return null;
    }
  }
  return null;
}

export function clearSessionCookie(): string {
  return '__Host-cloud_mail_session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0';
}

export function withoutLoginToken(envelope: unknown): unknown {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) return envelope;
  const result = { ...(envelope as Record<string, unknown>) };
  result.data = null;
  return result;
}
