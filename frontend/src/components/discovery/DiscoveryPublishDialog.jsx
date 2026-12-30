import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Search, ShieldCheck, X } from 'lucide-react';
import { Alert, Badge, Button, Input, Spinner } from '../ui';
import {
  ROLE_PAGE_SIZE,
  displayValue,
  effectiveValue,
  formatDateValue,
  friendlyDiscoveryError,
  publishBlockingReasons,
  publishOutcomeMessage,
  publishedJobIdOf,
  recordIsPublished,
  roleContext,
  roleDisplayName,
  roleIsActive,
} from '../../lib/discoveryReview';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { listActiveRoles } from '../../api/discoveryAdmin';

const labelClass = 'block text-[11px] font-semibold uppercase tracking-[0.12em] text-faint';
const valueClass = 'mt-1 break-words text-sm leading-relaxed text-ink';

const SummaryRow = ({ label, children }) => (
  <div>
    <dt className={labelClass}>{label}</dt>
    <dd className={valueClass}>{children}</dd>
  </div>
);

const DiscoveryPublishDialog = ({
  open,
  record,
  onClose,
  onConfirm,
  publishing = false,
  error = '',
  result = null,
}) => {
  const closeRef = useRef(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState('');
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0, limit: ROLE_PAGE_SIZE });
  const [selectedRole, setSelectedRole] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const debouncedQuery = useDebouncedValue(query, 250);
  const published = recordIsPublished(record);
  const blockingReasons = publishBlockingReasons(record);
  const success = Boolean(result) || published;
  const containerRef = useDialogFocus(open, onClose, closeRef);

  useEffect(() => {
    if (!open || success) return undefined;
    const controller = new AbortController();
    listActiveRoles({ q: debouncedQuery, page, limit: ROLE_PAGE_SIZE }, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRoles(Array.isArray(data?.data) ? data.data : []);
        const next = data?.pagination || {
          page,
          pages: 1,
          total: Array.isArray(data?.data) ? data.data.length : 0,
          limit: ROLE_PAGE_SIZE,
        };
        setPagination(next);
        if (page > Math.max(next.pages, 1)) setPage(Math.max(next.pages, 1));
      })
      .catch((requestError) => {
        if (requestError?.code === 'ERR_CANCELED' || controller.signal.aborted) return;
        setRoles([]);
        setRolesError(friendlyDiscoveryError(requestError, 'Active roles could not be loaded.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setRolesLoading(false);
      });

    return () => controller.abort();
  }, [open, success, debouncedQuery, page, reloadTick]);

  if (!open || !record) return null;

  const changeQuery = (value) => {
    setQuery(value);
    setPage(1);
    setRolesError('');
    setRolesLoading(true);
  };

  const changePage = (nextPage) => {
    setPage(nextPage);
    setRolesError('');
    setRolesLoading(true);
  };

  const retryRoles = () => {
    setRolesError('');
    setRolesLoading(true);
    setReloadTick((tick) => tick + 1);
  };

  const jobId = result?.job?._id || result?.job?.id || publishedJobIdOf(record);
  const providerName = record.provider || record.provenance?.provider || record.metadata?.providerId;
  const sourceUrl = record.externalUrl || record.provenance?.originalListingUrl;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !publishing) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="discovery-publish-title"
        aria-describedby="discovery-publish-description"
        className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-card border border-line bg-panel text-ink shadow-panel sm:rounded-card"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">Explicit publish</p>
            <h2 id="discovery-publish-title" className="mt-1 font-display text-xl font-semibold tracking-tight text-ink">
              Publish to the student job catalogue
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={publishing}
            aria-label="Close publish dialog"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <Alert tone="info" icon={ShieldCheck}>
            <span id="discovery-publish-description">
              Approval alone never publishes a job. This action creates a new OneEdu Job for students using the selected
              role. It does not overwrite existing jobs or applications.
            </span>
          </Alert>

          {error ? (
            <Alert tone="error" onDismiss={() => {}}>
              {error}
            </Alert>
          ) : null}

          {success ? (
            <Alert tone={result?.alreadyPublished || published ? 'info' : 'success'}>
              <p className="font-medium">
                {result ? publishOutcomeMessage(result) : 'This discovery record is already published.'}
              </p>
              {jobId ? <p className="mt-1 break-all text-xs">OneEdu Job ID: {jobId}</p> : null}
            </Alert>
          ) : null}

          <dl className="grid gap-4 rounded-card border border-line bg-raised/35 p-4 sm:grid-cols-2">
            <SummaryRow label="Job title">
              {displayValue(effectiveValue(record, 'title'))}
            </SummaryRow>
            <SummaryRow label="Company">
              {displayValue(effectiveValue(record, 'company'))}
            </SummaryRow>
            <SummaryRow label="Provider">{displayValue(providerName)}</SummaryRow>
            <SummaryRow label="Expiry">{formatDateValue(effectiveValue(record, 'expiresAt'))}</SummaryRow>
            <div className="sm:col-span-2">
              <dt className={labelClass}>Original listing URL</dt>
              <dd className="mt-1">
                {sourceUrl ? (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-full items-start gap-1.5 break-all text-sm font-medium text-forest underline-offset-4 hover:underline"
                  >
                    <span className="break-all">{sourceUrl}</span>
                    <ExternalLink size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-sm text-muted">Not provided</span>
                )}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className={labelClass}>Selected OneEdu role</dt>
              <dd className="mt-1 text-sm text-ink">
                {selectedRole ? (
                  <span>
                    <span className="font-medium">{roleDisplayName(selectedRole)}</span>
                    <span className="mt-0.5 block text-xs text-muted">{roleContext(selectedRole)}</span>
                  </span>
                ) : (
                  <span className="text-muted">Select an active role below</span>
                )}
              </dd>
            </div>
          </dl>

          {blockingReasons.length ? (
            <Alert tone="warning">
              <p className="font-medium">Publishing is blocked until these issues are resolved:</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {blockingReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {!success ? (
            <section aria-labelledby="discovery-role-heading" className="space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 id="discovery-role-heading" className="font-display text-lg font-semibold tracking-tight text-ink">
                    Choose an active OneEdu role
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Roles are loaded from the existing catalogue. No roles are created automatically.
                  </p>
                </div>
                <Badge tone="neutral">
                  {rolesLoading ? 'Loading roles…' : `${pagination.total} active roles`}
                </Badge>
              </div>

              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
                  aria-hidden="true"
                />
                <label htmlFor="discovery-role-search" className="sr-only">
                  Search active roles
                </label>
                <Input
                  id="discovery-role-search"
                  type="search"
                  value={query}
                  onChange={(event) => changeQuery(event.target.value)}
                  placeholder="Search roles by title"
                  className="pl-10"
                />
              </div>

              {rolesError ? (
                <Alert tone="error">
                  {rolesError}{' '}
                  <button
                    type="button"
                    onClick={retryRoles}
                    className="font-medium underline underline-offset-4"
                  >
                    Try again
                  </button>
                </Alert>
              ) : null}

              <div className="max-h-64 overflow-y-auto rounded-card border border-line">
                {rolesLoading ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-muted">
                    <Spinner size={16} /> Loading active roles…
                  </div>
                ) : roles.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted">
                    No active roles matched. Create or activate roles in the admin catalogue first.
                  </p>
                ) : (
                  <ul className="divide-y divide-line">
                    {roles.map((role) => {
                      const active = roleIsActive(role);
                      const checked = selectedRole?._id === role._id;
                      return (
                        <li key={role._id}>
                          <label
                            className={`flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors ${
                              checked ? 'bg-forest/[0.06]' : 'hover:bg-ink/[0.03]'
                            }`}
                          >
                            <input
                              type="radio"
                              name="discovery-publish-role"
                              value={role._id}
                              checked={checked}
                              onChange={() => setSelectedRole(role)}
                              className="mt-1 h-4 w-4 accent-forest"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-2">
                                <span className="font-medium text-ink">{roleDisplayName(role)}</span>
                                <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : 'Inactive'}</Badge>
                              </span>
                              <span className="mt-0.5 block text-xs text-muted">{roleContext(role)}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {pagination.pages > 1 ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-muted">
                    Page {pagination.page} of {pagination.pages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1 || rolesLoading}
                      onClick={() => changePage(Math.max(1, page - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= Math.max(pagination.pages, 1) || rolesLoading}
                      onClick={() => changePage(page + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-line bg-raised/50 px-5 py-4 sm:flex-row sm:justify-end">
          {success ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={publishing}>
                Cancel
              </Button>
              <Button
                icon={ShieldCheck}
                loading={publishing}
                disabled={!selectedRole || blockingReasons.length > 0}
                onClick={() => selectedRole && onConfirm(selectedRole._id)}
              >
                Publish to job catalogue
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default DiscoveryPublishDialog;
