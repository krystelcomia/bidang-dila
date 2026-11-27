export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    if (res.status === 413) {
      throw new ApiError(
        'Masyadong malaki ang voice recording file (> 4.5 MB) para sa kasalukuyang upload limit. Subukang mag-record ng mas maikling sagot.',
        413
      );
    }
    const errMsg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error: string }).error)
        : `Nabigo ang kahilingan (${res.status}).`;
    throw new ApiError(errMsg, res.status);
  }

  return data as T;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getDifficultyBadgeClasses(difficulty: string): string {
  if (difficulty === 'Easy') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (difficulty === 'Intermediate') return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-indigo-50 text-indigo-700 border-indigo-200';
}

export function getDifficultyLabel(difficulty: string): string {
  if (difficulty === 'Easy') return 'Madali (Easy)';
  if (difficulty === 'Intermediate') return 'Katamtaman (Intermediate)';
  return 'Mataas (Advanced)';
}

export function getResponseStatusMeta(status: string): {
  label: string;
  classes: string;
} {
  if (status === 'evaluated') {
    return {
      label: 'Nasuri na',
      classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (status === 'needs_revision') {
    return {
      label: 'Kailangang Ulitin',
      classes: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    label: 'Naghihintay ng Pagsusuri',
    classes: 'bg-blue-50 text-blue-700 border-blue-200',
  };
}
