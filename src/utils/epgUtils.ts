import type { EpgProgram } from '../types/tv';

export function formatItalianTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString('it-IT', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatItalianDateHeader(date: Date = new Date()): string {
  const formatted = date.toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function getCurrentAndNextProgram(
  programs: EpgProgram[],
  nowMs: number = Date.now()
): {
  current: EpgProgram | null;
  next: EpgProgram | null;
  progressPercent: number;
} {
  if (!programs || programs.length === 0) {
    return { current: null, next: null, progressPercent: 0 };
  }

  let currentIdx = -1;
  for (let i = 0; i < programs.length; i++) {
    const start = new Date(programs[i].startTime).getTime();
    const end = new Date(programs[i].endTime).getTime();
    if (nowMs >= start && nowMs < end) {
      currentIdx = i;
      break;
    }
  }

  if (currentIdx === -1) {
    // Find first upcoming program
    const nextIdx = programs.findIndex((p) => new Date(p.startTime).getTime() > nowMs);
    if (nextIdx >= 0) {
      return {
        current: null,
        next: programs[nextIdx],
        progressPercent: 0,
      };
    }
    return {
      current: programs[programs.length - 1],
      next: null,
      progressPercent: 100,
    };
  }

  const current = programs[currentIdx];
  const next = currentIdx + 1 < programs.length ? programs[currentIdx + 1] : null;
  const start = new Date(current.startTime).getTime();
  const end = new Date(current.endTime).getTime();
  const duration = Math.max(1, end - start);
  const elapsed = Math.max(0, Math.min(duration, nowMs - start));
  const progressPercent = Math.round((elapsed / duration) * 100);

  return { current, next, progressPercent };
}

export function dedupeEpgPrograms(programs: EpgProgram[], channelId: string): EpgProgram[] {
  if (!Array.isArray(programs) || programs.length === 0) return [];
  const seenSlots = new Set<string>();
  const seenIds = new Set<string>();
  const result: EpgProgram[] = [];

  for (let i = 0; i < programs.length; i++) {
    const p = programs[i];
    if (!p || !p.startTime || !p.endTime) continue;

    const slotKey = `${p.startTime}|${p.endTime}`;
    if (seenSlots.has(slotKey) || seenSlots.has(`start:${p.startTime}`)) continue;
    seenSlots.add(slotKey);
    seenSlots.add(`start:${p.startTime}`);

    let safeId = p.id || `${channelId}-${p.startTime}-${p.endTime}`;
    if (seenIds.has(safeId)) {
      safeId = `${safeId}-${i}`;
    }
    seenIds.add(safeId);

    result.push(safeId === p.id ? p : { ...p, id: safeId });
  }

  return result;
}

