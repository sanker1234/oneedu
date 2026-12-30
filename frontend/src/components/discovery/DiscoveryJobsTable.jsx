import { AlertTriangle, Briefcase, Eye } from 'lucide-react';
import { Badge, Button, EmptyState, ErrorState, Skeleton } from '../ui';
import { ApprovalStatusBadge, PublicationStatusBadge } from './DiscoveryStatusBadge';
import {
  displayValue,
  formatDateValue,
  formatEmploymentType,
  formatSalary,
  recordIsPublished,
} from '../../lib/discoveryReview';

const cellLabel = 'text-[10px] font-semibold uppercase tracking-[0.12em] text-faint';
const cellValue = 'mt-1 text-sm leading-snug text-ink';

const duplicateWarningCount = (record) =>
  Array.isArray(record?.duplicateWarnings) ? record.duplicateWarnings.length : 0;

const TableSkeleton = () => (
  <div className="overflow-hidden rounded-card border border-line bg-panel" aria-label="Loading discovered jobs">
    <div className="border-b border-line bg-raised/60 px-4 py-3">
      <Skeleton className="h-3 w-44" />
    </div>
    <div className="divide-y divide-line/70">
      {[0, 1, 2, 3, 4].map((item) => (
        <div key={item} className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))]">
          <div className="space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          {[0, 1, 2, 3].map((cell) => (
            <Skeleton key={cell} className="h-3 w-3/4" />
          ))}
        </div>
      ))}
    </div>
  </div>
);

const RecordTitle = ({ record, onSelect }) => (
  <button
    type="button"
    onClick={(event) => {
      event.stopPropagation();
      onSelect(record);
    }}
    className="text-left font-medium text-ink underline-offset-4 transition-colors hover:text-forest hover:underline"
  >
    {displayValue(record?.effectiveValues?.title || record?.title, 'Untitled job')}
  </button>
);

const RowActions = ({ record, onSelect }) => (
  <Button
    variant="secondary"
    size="sm"
    icon={recordIsPublished(record) ? Eye : Briefcase}
    onClick={(event) => {
      event.stopPropagation();
      onSelect(record);
    }}
    aria-label={`${recordIsPublished(record) ? 'View' : 'Review'} ${record?.title || 'discovered job'}`}
  >
    {recordIsPublished(record) ? 'View' : 'Review'}
  </Button>
);

const DiscoveryJobsTable = ({
  records = [],
  loading = false,
  error = '',
  onRetry,
  onSelect,
  onClearFilters,
  pagination = { page: 1, pages: 1, total: 0, limit: 10 },
  page = 1,
  onPageChange,
}) => {
  if (loading) return <TableSkeleton />;

  if (error) {
    return <ErrorState title="Discovered jobs could not load" message={error} onRetry={onRetry} />;
  }

  if (!records.length) {
    return (
      <EmptyState
        icon={Briefcase}
        title="No discovery records match"
        description="Try a different search, approval status, source or provider. Discovery records appear here after a provider sync."
        action={
          onClearFilters ? (
            <Button variant="secondary" size="sm" onClick={onClearFilters}>
              Clear filters
            </Button>
          ) : null
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="hidden overflow-x-auto rounded-card border border-line bg-panel lg:block">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b border-line bg-raised/60 text-[10px] uppercase tracking-[0.12em] text-faint">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Job</th>
              <th scope="col" className="px-4 py-3 font-semibold">Provider</th>
              <th scope="col" className="px-4 py-3 font-semibold">Location &amp; type</th>
              <th scope="col" className="px-4 py-3 font-semibold">Salary</th>
              <th scope="col" className="px-4 py-3 font-semibold">Dates</th>
              <th scope="col" className="px-4 py-3 font-semibold">Status</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {records.map((record) => (
              <tr
                key={record._id}
                onClick={() => onSelect(record)}
                className="cursor-pointer align-top transition-colors hover:bg-ink/[0.02]"
              >
                <td className="px-4 py-4">
                  <RecordTitle record={record} onSelect={onSelect} />
                  <p className="mt-0.5 text-xs text-muted">
                    {displayValue(record?.effectiveValues?.company || record?.metadata?.companyName, 'Company not provided')}
                  </p>
                  {duplicateWarningCount(record) > 0 ? (
                    <span className="mt-1.5 inline-flex">
                      <Badge tone="warning" icon={AlertTriangle}>
                        {duplicateWarningCount(record)} duplicate warning{duplicateWarningCount(record) === 1 ? '' : 's'}
                      </Badge>
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-4">
                  <p className={cellValue}>{displayValue(record.provider || record.provenance?.provider)}</p>
                  <p className="mt-0.5 text-[11px] text-faint">
                    {record.metadata?.providerId || record.provenance?.providerId || 'Identifier not provided'}
                  </p>
                </td>
                <td className="px-4 py-4">
                  <p className={cellValue}>{displayValue(record.effectiveValues?.location || record.metadata?.location)}</p>
                  <p className="mt-0.5 text-[11px] text-faint">{formatEmploymentType(record)}</p>
                </td>
                <td className="px-4 py-4">
                  <p className={cellValue}>{formatSalary(record)}</p>
                </td>
                <td className="px-4 py-4">
                  <p className="text-[11px] text-muted">
                    <span className="font-medium text-ink/75">Published:</span> {formatDateValue(record.publishedDate)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    <span className="font-medium text-ink/75">Expires:</span>{' '}
                    {formatDateValue(record.effectiveValues?.expiresAt)}
                  </p>
                </td>
                <td className="px-4 py-4">
                  <div className="flex flex-col items-start gap-1.5">
                    <ApprovalStatusBadge status={record.approvalStatus} />
                    <PublicationStatusBadge record={record} />
                  </div>
                </td>
                <td className="px-4 py-4 text-right">
                  <RowActions record={record} onSelect={onSelect} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 lg:hidden">
        {records.map((record) => (
          <article key={record._id} className="rounded-card border border-line bg-panel p-4 shadow-soft">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <RecordTitle record={record} onSelect={onSelect} />
                <p className="mt-1 text-xs text-muted">
                  {displayValue(record?.effectiveValues?.company || record?.metadata?.companyName, 'Company not provided')}
                </p>
              </div>
              <RowActions record={record} onSelect={onSelect} />
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              <ApprovalStatusBadge status={record.approvalStatus} />
              <PublicationStatusBadge record={record} />
              {duplicateWarningCount(record) > 0 ? (
                <Badge tone="warning" icon={AlertTriangle}>
                  {duplicateWarningCount(record)} warning{duplicateWarningCount(record) === 1 ? '' : 's'}
                </Badge>
              ) : null}
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-3">
              <div>
                <dt className={cellLabel}>Provider</dt>
                <dd className="mt-0.5 text-sm text-ink">{displayValue(record.provider || record.provenance?.provider)}</dd>
              </div>
              <div>
                <dt className={cellLabel}>Location</dt>
                <dd className="mt-0.5 text-sm text-ink">
                  {displayValue(record.effectiveValues?.location || record.metadata?.location)}
                </dd>
              </div>
              <div>
                <dt className={cellLabel}>Salary</dt>
                <dd className="mt-0.5 text-sm text-ink">{formatSalary(record)}</dd>
              </div>
              <div>
                <dt className={cellLabel}>Employment</dt>
                <dd className="mt-0.5 text-sm text-ink">{formatEmploymentType(record)}</dd>
              </div>
              <div>
                <dt className={cellLabel}>Published</dt>
                <dd className="mt-0.5 text-sm text-ink">{formatDateValue(record.publishedDate)}</dd>
              </div>
              <div>
                <dt className={cellLabel}>Expires</dt>
                <dd className="mt-0.5 text-sm text-ink">{formatDateValue(record.effectiveValues?.expiresAt)}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm text-muted">
          {pagination.total} discovered {pagination.total === 1 ? 'record' : 'records'} · page {pagination.page} of{' '}
          {Math.max(pagination.pages, 1)}
        </span>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= Math.max(pagination.pages, 1)}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
};

export default DiscoveryJobsTable;
