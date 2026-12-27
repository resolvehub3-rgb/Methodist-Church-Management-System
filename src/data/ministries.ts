import type { Ministry } from '../types/gracehub';

export const CHURCH_MINISTRIES: readonly string[] = [
  "Men's Fellowship",
  "Women's Fellowship",
  'Boys and Girls Brigade',
  'Girls Fellowship',
  'Singing Band',
  'Church Choir',
  'Suzana',
  'Guild',
  'Christ Little Band',
  'Youth Fellowship',
];

const REMOVED_DEFAULT_MINISTRIES = new Set(['general fellowship']);

export function isRemovedDefaultMinistry(name?: string | null): boolean {
  if (!name) return false;
  return REMOVED_DEFAULT_MINISTRIES.has(name.trim().toLowerCase());
}

export function getMinistryAccentColor(name: string): 'purple' | 'gold' {
  const idx = CHURCH_MINISTRIES.findIndex((m) => m.toLowerCase() === name.trim().toLowerCase());
  if (idx >= 0) return idx % 2 === 1 ? 'gold' : 'purple';
  return 'purple';
}

export function getMinistryOptions(
  ministries: readonly (Ministry | string)[],
  extraValue?: string,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const add = (raw?: string | null) => {
    const cleaned = (raw ?? '').trim();
    if (!cleaned || isRemovedDefaultMinistry(cleaned)) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(cleaned);
  };

  for (const name of CHURCH_MINISTRIES) {
    add(name);
  }
  for (const item of ministries) {
    add(typeof item === 'string' ? item : item.name);
  }
  if (extraValue) {
    add(extraValue);
  }

  return result;
}

export interface MergedMinistry extends Ministry {
  persisted: boolean;
}

export function mergeWithDefaultMinistries(ministries: readonly Ministry[]): MergedMinistry[] {
  const persistedByKey = new Map<string, Ministry>();
  const custom: MergedMinistry[] = [];

  for (const m of ministries) {
    if (isRemovedDefaultMinistry(m.name)) continue;
    persistedByKey.set(m.name.trim().toLowerCase(), m);
  }

  const defaults: MergedMinistry[] = CHURCH_MINISTRIES.map((name, idx) => {
    const key = name.toLowerCase();
    const existing = persistedByKey.get(key);
    if (existing) {
      persistedByKey.delete(key);
      return { ...existing, persisted: true };
    }
    return {
      id: `default-min-${idx}-${key.replace(/[^a-z0-9]+/g, '-')}`,
      name,
      description: `${name} department activities.`,
      leaderName: 'Unassigned',
      meetingSchedule: 'TBD',
      location: 'Main Sanctuary',
      status: 'Active',
      accentColor: idx % 2 === 1 ? 'gold' : 'purple',
      memberIds: [],
      activities: [],
      createdAt: '',
      persisted: false,
    };
  });

  for (const remaining of persistedByKey.values()) {
    custom.push({ ...remaining, persisted: true });
  }

  return [...defaults, ...custom];
}
