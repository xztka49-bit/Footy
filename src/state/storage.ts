/* ============================================================================
 * Local persistence helpers (localStorage). Saves are stored under one key
 * as a map { [saveId]: GameSave }. Used for offline mode, as a write-through
 * cache in Firebase mode, and for the save-slot list.
 * ========================================================================== */
import type { GameSave, SaveSlotSummary } from '../core/types';

const SAVES_KEY = 'footy.saves.v3';
const ACTIVE_KEY = 'footy.activeSave.v3';

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch { return null; }
}

export function loadLocalSaves(): Record<string, GameSave> {
  const s = storage();
  if (!s) return {};
  try {
    const raw = s.getItem(SAVES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export function saveLocalSave(save: GameSave): void {
  const s = storage();
  if (!s) return;
  try {
    const all = loadLocalSaves();
    all[save.id] = save;
    // keep the 12 most recently updated saves to stay within quota
    const ids = Object.keys(all).sort((a, b) => (all[b].updatedAt ?? '').localeCompare(all[a].updatedAt ?? ''));
    for (const id of ids.slice(12)) delete all[id];
    s.setItem(SAVES_KEY, JSON.stringify(all));
  } catch { /* quota exceeded - ignore, cloud copy still exists */ }
}

export function deleteLocalSave(saveId: string): void {
  const s = storage();
  if (!s) return;
  try {
    const all = loadLocalSaves();
    delete all[saveId];
    s.setItem(SAVES_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}

export function getActiveSaveId(): string | null {
  return storage()?.getItem(ACTIVE_KEY) ?? null;
}

export function setActiveSaveId(id: string | null): void {
  const s = storage();
  if (!s) return;
  try { if (id) s.setItem(ACTIVE_KEY, id); else s.removeItem(ACTIVE_KEY); } catch { /* ignore */ }
}

export function loadActiveSave(): GameSave | null {
  const id = getActiveSaveId();
  if (!id) return null;
  const all = loadLocalSaves();
  return all[id] ?? null;
}

export function summarizeSave(save: GameSave, clubName: string): SaveSlotSummary {
  return {
    id: save.id,
    mode: save.mode,
    playerName: save.player?.profile.name ?? '—',
    clubName,
    season: save.season,
    day: save.dayIndex,
    updatedAt: save.updatedAt,
  };
}
