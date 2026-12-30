import { Badge } from '../ui';
import {
  auditActionLabel,
  auditActionTone,
  auditActorLabel,
  formatDateTime,
} from '../../lib/discoveryReview';

const DiscoveryAuditHistory = ({ entries = [] }) => {
  if (!entries.length) {
    return (
      <p className="rounded-lg border border-dashed border-line bg-raised/40 px-4 py-5 text-sm text-muted">
        No audit history is available for this record yet.
      </p>
    );
  }

  const ordered = [...entries].reverse();

  return (
    <ol className="space-y-0 border-l border-line pl-4">
      {ordered.map((entry, index) => (
        <li key={`${entry.action || 'entry'}-${entry.at || index}-${index}`} className="relative pb-5 last:pb-0">
          <span
            className="absolute -left-[1.35rem] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-panel bg-forest"
            aria-hidden="true"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={auditActionTone(entry.action)}>{auditActionLabel(entry.action)}</Badge>
            <span className="text-xs text-muted">{formatDateTime(entry.at)}</span>
          </div>
          <p className="mt-1 break-all text-[11px] text-faint">{auditActorLabel(entry)}</p>
          {entry.via ? <p className="mt-1 text-xs text-muted">Via {entry.via}</p> : null}
          {entry.note ? <p className="mt-1.5 text-sm leading-relaxed text-muted">{entry.note}</p> : null}
          {Array.isArray(entry.fields) && entry.fields.length ? (
            <p className="mt-1 text-xs text-muted">Fields: {entry.fields.join(', ')}</p>
          ) : null}
          {entry.jobId ? <p className="mt-1 break-all text-xs text-muted">Job: {entry.jobId}</p> : null}
        </li>
      ))}
    </ol>
  );
};

export default DiscoveryAuditHistory;
