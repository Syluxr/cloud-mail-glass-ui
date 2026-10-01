export interface PermissionProfile {
  permKeys?: unknown;
  type?: unknown;
  role?: unknown;
}

export type AdminSection = 'overview' | 'users' | 'mail' | 'settings';

const SECTION_PERMISSION: Record<Exclude<AdminSection, 'overview'>, string> = {
  users: 'user:query',
  mail: 'all-email:query',
  settings: 'setting:query',
};

const ADMIN_PERMISSIONS = new Set([
  ...Object.values(SECTION_PERMISSION),
  'analysis:query',
]);

function permissionKeys(profile: PermissionProfile): string[] {
  return Array.isArray(profile.permKeys)
    ? profile.permKeys.filter((key): key is string => typeof key === 'string')
    : [];
}

export function canOpenAdmin(profile: PermissionProfile): boolean {
  const keys = permissionKeys(profile);
  return keys.includes('*') || keys.some((key) => ADMIN_PERMISSIONS.has(key));
}

export function canAccessAdminSection(profile: PermissionProfile, section: AdminSection): boolean {
  const keys = permissionKeys(profile);
  if (keys.includes('*')) return true;
  if (section === 'overview') return keys.includes('analysis:query');
  return keys.includes(SECTION_PERMISSION[section]);
}

export function resolvePostLoginPath(profile: PermissionProfile): '/admin' | '/mail/inbox' {
  return canOpenAdmin(profile) ? '/admin' : '/mail/inbox';
}
