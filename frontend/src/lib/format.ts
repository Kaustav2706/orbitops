export function truncateKey(value: string | null | undefined, head = 5, tail = 4): string {
  if (!value) return '—';
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (match && match[1]) return match[1];
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function formatTimestampUtc(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const isoStr = date.toISOString();
  return `${isoStr.slice(11, 23)} UTC`;
}

export function formatDateTimeUtc(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const isoStr = date.toISOString();
  return `${isoStr.slice(0, 10)} ${isoStr.slice(11, 19)} UTC`;
}

export function formatDurationCompact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isStellarPublicKey(value: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(value.trim());
}

export function extractGstinFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = /\b(\d{2}[A-Z]{5}\d{4}[A-Z]{1}[A-Z\d]{1}Z[A-Z\d]{1})\b/i.exec(text);
  return match && match[1] ? match[1].toUpperCase() : null;
}

export function mergeGstinIntoDescription(
  description: string,
  gstin: string,
): string {
  const cleanedGstin = gstin.trim().toUpperCase();
  const stripped = description
    .replace(/\s*\|?\s*GSTIN:\s*[A-Z0-9-]+/gi, '')
    .trim();
  if (!cleanedGstin) return stripped;
  return stripped ? `${stripped} | GSTIN: ${cleanedGstin}` : `GSTIN: ${cleanedGstin}`;
}

export function buildStellarExplorerTxUrl(txHash: string): string {
  const base =
    import.meta.env.VITE_STELLAR_EXPLORER_TX_BASE?.replace(/\/+$/, '') ||
    'https://stellar.expert/explorer/testnet/tx';
  return `${base}/${encodeURIComponent(txHash)}`;
}
