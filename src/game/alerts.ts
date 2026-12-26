import { formatDate, uid } from './utils';
import type {
  AlertPopupBundleRow,
  AlertPopupItem,
  AlertPopupMode,
  FeedEntry,
  GameState,
  MilestoneBanner,
} from './types';

const QUIET_TITLE_RE =
  /\b(quiet month|bills paid|music checks cleared|world wire|street headline|monthly paycheck|bank interest|passive rent|rent collected|work shift)\b/i;

const CRITICAL_TITLE_RE =
  /\b(killed|shot dead|passed away|tragedy|stray bullet|revenge killing|street hit|died|fatal|overdose|stash raided|narcotics raid|raid shootout|busted|arrested|eviction order|evicted|tax lien|property tax lien|born|welcomed|new baby|gave birth|newborn|pregnant|pregnancy|released|walked out|time served|blood war tragedy|fatal heart attack)\b/i;

const IMPORTANT_TITLE_RE =
  /\b(caught receipts|cheating|divorce|broke up|repo man|impounded|trashed your|brick-tagged|pressed|jumped|attacked|ambushed|debt collectors|came down with|depression|hypertension|ptsd|addiction|dependency|spiral|rehab|cut ties|promoted to|rank up|borrowed car returned|response track|school drama|honor list|married|engaged|betrayal|shot caller|collapsed|wiped out|blackout|crackdown|riot|armageddon|fired)\b/i;

export function classifyFeedEntrySeverity(entry: FeedEntry): 'critical' | 'important' | 'quiet' {
  const title = entry.title || '';
  const body = entry.body || '';
  if (QUIET_TITLE_RE.test(title)) {
    return 'quiet';
  }
  if (CRITICAL_TITLE_RE.test(title) || /\b(died|killed|passed away|overdose)\b/i.test(body) && entry.category === 'conflict') {
    return 'critical';
  }
  if (entry.category === 'milestone' || entry.category === 'conflict' || entry.category === 'law') {
    return 'important';
  }
  if (IMPORTANT_TITLE_RE.test(title)) {
    return 'important';
  }
  if (title.startsWith('Household Check')) {
    return entry.location === 'County Lockup' ? 'important' : 'quiet';
  }
  return 'quiet';
}

export function toneForFeedEntry(
  entry: FeedEntry,
  severity: 'critical' | 'important'
): MilestoneBanner['tone'] {
  const t = entry.title || '';
  if (/\b(killed|shot dead|passed away|tragedy|stray bullet|revenge killing|street hit|died|fatal|overdose|raid|busted|arrested|evicted|eviction|pressed|jumped|trashed|brick-tagged|debt collectors|fired)\b/i.test(t)) {
    return 'brick';
  }
  if (/\b(born|welcomed|new baby|gave birth|newborn|released|walked out|time served|honor list|home kept|recovery)\b/i.test(t)) {
    return 'emerald';
  }
  if (/\b(promoted|rank up|married|engaged|tax lien|response track|pregnant|pregnancy|shot caller)\b/i.test(t)) {
    return 'gold';
  }
  if (/\b(caught receipts|cheating|divorce|broke up|spiral|dependency|addiction|depression|ptsd)\b/i.test(t)) {
    return 'purple';
  }
  if (entry.category === 'money' || /\b(borrowed car|repo|impounded)\b/i.test(t)) {
    return 'blue';
  }
  if (severity === 'critical') return 'brick';
  return 'bone';
}

function toAlertItem(entry: FeedEntry, severity: 'critical' | 'important'): AlertPopupItem {
  return {
    id: uid('al'),
    severity,
    tone: toneForFeedEntry(entry, severity),
    location: entry.location,
    title: entry.title,
    body: entry.body,
    month: entry.month,
    year: entry.year,
    speakerId: entry.speakerId,
    speakerName: entry.speakerName,
    deltas: entry.deltas ? entry.deltas.map((d) => ({ ...d })) : undefined,
  };
}

function bundleAlertItems(
  items: AlertPopupItem[],
  month: number,
  year: number,
  titleOverride?: string
): AlertPopupItem {
  const hasCritical = items.some((x) => x.severity === 'critical');
  const rows: AlertPopupBundleRow[] = items.slice(0, 8).map((x) => ({
    id: x.id,
    title: x.title,
    location: x.location,
    tone: x.tone,
    deltas: x.deltas,
  }));
  const extra = items.length - rows.length;
  return {
    id: uid('alb'),
    severity: hasCritical ? 'critical' : 'important',
    tone: hasCritical ? 'brick' : 'gold',
    location: `${items.length} updates`,
    title: titleOverride ?? `This Month · ${formatDate(month, year)}`,
    body:
      extra > 0
        ? `Several notable moments happened together (+${extra} more logged in Life Feed).`
        : 'Several notable moments happened together. All details are also saved in your Life Feed.',
    month,
    year,
    isBundle: true,
    bundledItems: rows,
  };
}

/**
 * Turns a single turn's newly generated feed entries into queued BitLife-style alert popups.
 * - `mode === 'off'` -> []
 * - `mode === 'critical'` -> critical moments only
 * - `mode === 'important'` (default) -> critical + important moments
 * - When 4+ alerts fire in the same turn, keeps the #1 critical alert standalone (if any)
 *   and bundles the rest into a single "This Month" summary card.
 */
export function buildMonthlyAlertPopups(
  newEntries: FeedEntry[],
  mode: AlertPopupMode = 'important',
  month: number,
  year: number
): AlertPopupItem[] {
  if (mode === 'off' || newEntries.length === 0) return [];

  const seenTitles = new Set<string>();
  const matched: AlertPopupItem[] = [];
  for (const entry of newEntries) {
    const sev = classifyFeedEntrySeverity(entry);
    if (sev === 'quiet') continue;
    if (mode === 'critical' && sev !== 'critical') continue;
    const key = entry.title.trim().toLowerCase();
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    matched.push(toAlertItem(entry, sev));
  }

  if (matched.length === 0) return [];

  // Critical alerts surface before important ones
  const ordered = [
    ...matched.filter((x) => x.severity === 'critical'),
    ...matched.filter((x) => x.severity === 'important'),
  ];

  if (ordered.length <= 3) return ordered;

  // 4+ alerts in one month: keep the top critical card standalone (if present) and bundle the rest
  if (ordered[0].severity === 'critical') {
    const [lead, ...rest] = ordered;
    return [lead, bundleAlertItems(rest, month, year)];
  }
  return [bundleAlertItems(ordered, month, year)];
}

/**
 * Compacts an accumulated queue (e.g., across a multi-month prison skip) so players
 * never face a huge wall of popups—keeping up to 1 critical lead card plus 1 summary bundle.
 */
export function compactAlertQueue(
  queue: AlertPopupItem[],
  month: number,
  year: number,
  titleOverride?: string
): AlertPopupItem[] {
  const flat: AlertPopupItem[] = [];
  const seen = new Set<string>();
  for (const item of queue) {
    if (item.isBundle && item.bundledItems) {
      for (const row of item.bundledItems) {
        const key = row.title.trim().toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        flat.push({
          id: row.id,
          severity: row.tone === 'brick' ? 'critical' : 'important',
          tone: row.tone,
          location: row.location,
          title: row.title,
          body: '',
          month: item.month,
          year: item.year,
          deltas: row.deltas,
        });
      }
    } else {
      const key = item.title.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      flat.push(item);
    }
  }
  if (flat.length <= 3) return flat;
  const ordered = [
    ...flat.filter((x) => x.severity === 'critical'),
    ...flat.filter((x) => x.severity === 'important'),
  ];
  if (ordered[0].severity === 'critical') {
    const [lead, ...rest] = ordered;
    return [lead, bundleAlertItems(rest, month, year, titleOverride)];
  }
  return [bundleAlertItems(ordered, month, year, titleOverride)];
}

export function getAlertPopupMode(state: GameState): AlertPopupMode {
  return state.settings.alertPopupMode ?? 'important';
}
