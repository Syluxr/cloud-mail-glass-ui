export type SafeSettingKey = 'send' | 'receive' | 'register' | 'manyEmail' | 'addEmail' | 'autoRefresh';
export type SafeSettingPatch = Partial<Record<SafeSettingKey, number>>;

const BOOLEAN_SWITCHES: readonly SafeSettingKey[] = ['send', 'receive', 'register', 'manyEmail', 'addEmail'];
const REFRESH_INTERVALS = new Set([0, 3, 5, 10, 15, 20]);

export function createSafeSettingsPatch(input: unknown): SafeSettingPatch {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};

  const source = input as Record<string, unknown>;
  const patch: SafeSettingPatch = {};
  for (const key of BOOLEAN_SWITCHES) {
    if (source[key] === 0 || source[key] === 1) patch[key] = source[key];
  }
  if (typeof source.autoRefresh === 'number' && REFRESH_INTERVALS.has(source.autoRefresh)) {
    patch.autoRefresh = source.autoRefresh;
  }
  return patch;
}
