import { RotateCcw, Search } from 'lucide-react';
import { Button, Input, Select } from '../ui';
import { hasActiveFilters } from '../../lib/discoveryReview';

const labelClass = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-faint';

const DiscoveryFilters = ({
  filters,
  onChange,
  onClear,
  sources = [],
  sourcesLoading = false,
  sourcesError = '',
  disabled = false,
}) => {
  const active = hasActiveFilters(filters);

  return (
    <section aria-labelledby="discovery-filters-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="discovery-filters-heading" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
          Filters
        </h2>
        <Button
          variant="ghost"
          size="sm"
          icon={RotateCcw}
          onClick={onClear}
          disabled={!active || disabled}
        >
          Clear filters
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <label htmlFor="discovery-search" className={labelClass}>
            Search
          </label>
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="discovery-search"
              type="search"
              value={filters.q}
              onChange={(event) => onChange('q', event.target.value)}
              placeholder="Job title or company"
              className="pl-10"
              disabled={disabled}
            />
          </div>
        </div>

        <div>
          <label htmlFor="discovery-approval-status" className={labelClass}>
            Approval status
          </label>
          <Select
            id="discovery-approval-status"
            value={filters.approvalStatus}
            onChange={(event) => onChange('approvalStatus', event.target.value)}
            disabled={disabled}
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        </div>

        <div>
          <label htmlFor="discovery-source" className={labelClass}>
            Source
          </label>
          <Select
            id="discovery-source"
            value={filters.source}
            onChange={(event) => onChange('source', event.target.value)}
            disabled={disabled || sourcesLoading}
          >
            <option value="">{sourcesLoading ? 'Loading sources…' : 'All sources'}</option>
            {sources.map((source) => (
              <option key={source._id} value={source._id}>
                {source.sourceName || source.name || source._id}
              </option>
            ))}
          </Select>
          {sourcesError ? <p className="mt-1 text-[11px] text-clay">{sourcesError}</p> : null}
        </div>

        <div>
          <label htmlFor="discovery-provider" className={labelClass}>
            Provider
          </label>
          <Input
            id="discovery-provider"
            type="search"
            value={filters.provider}
            onChange={(event) => onChange('provider', event.target.value)}
            placeholder="e.g. jobicy"
            disabled={disabled}
          />
        </div>
      </div>
    </section>
  );
};

export default DiscoveryFilters;
