import { CheckCircle2, Clock3, Send, XCircle } from 'lucide-react';
import { Skeleton } from '../ui';
import { overviewItems } from '../../lib/discoveryReview';

const icons = {
  pending: Clock3,
  approved: CheckCircle2,
  rejected: XCircle,
  published: Send,
};

const DiscoveryOverview = ({ counts, loading, error }) => {
  const items = overviewItems(counts);

  return (
    <section aria-labelledby="discovery-overview-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="discovery-overview-heading" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
            Discovery overview
          </h2>
          <p className="mt-1 text-xs text-muted">
            Pending, approved and rejected counts are catalogue-wide totals returned by the discovery API.
          </p>
        </div>
        {error ? <p className="text-xs text-clay">{error}</p> : null}
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-4">
        {items.map((item) => {
          const Icon = icons[item.key];
          return (
            <div key={item.key} className="bg-panel px-4 py-4 sm:px-5">
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                <Icon size={12} aria-hidden="true" />
                {item.label}
              </dt>
              <dd className="mt-2 font-display text-[1.8rem] font-semibold leading-none tracking-tight text-ink tabular">
                {loading ? <Skeleton className="h-7 w-10" /> : item.value ?? '—'}
              </dd>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{item.hint}</p>
            </div>
          );
        })}
      </dl>
      {!loading && counts?.published == null ? (
        <p className="text-[11px] leading-relaxed text-faint">
          The current discovery API does not expose a published-count filter, so no catalogue-wide published total is
          shown. Publication is indicated per record in the table and detail view.
        </p>
      ) : null}
    </section>
  );
};

export default DiscoveryOverview;
