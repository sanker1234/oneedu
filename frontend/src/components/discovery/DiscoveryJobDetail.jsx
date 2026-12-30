import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  Link2,
  MapPin,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Alert, Badge, Button, ConfirmDialog, Spinner } from '../ui';
import { cx } from '../../lib/styles';
import DiscoveryAuditHistory from './DiscoveryAuditHistory';
import DiscoveryReviewForm from './DiscoveryReviewForm';
import { ApprovalStatusBadge, PublicationStatusBadge } from './DiscoveryStatusBadge';
import { useDialogFocus } from '../../lib/useDialogFocus';
import {
  displayValue,
  effectiveValue,
  formatDateValue,
  formatDateTime,
  formatEmploymentType,
  formatSalary,
  getAvailableActions,
  isAdminEdited,
  providerValue,
  publishedJobIdOf,
  recordIsPublished,
  safeHttpUrl,
  sourceDisplayName,
} from '../../lib/discoveryReview';

const labelClass = 'text-[10px] font-semibold uppercase tracking-[0.14em] text-faint';

const providerText = (record, field) => {
  const value = providerValue(record, field);
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'Not provided';
  return displayValue(value);
};

const DetailItem = ({ label, children, edited = false, provider = '', full = false, mono = false }) => (
  <div className={full ? 'sm:col-span-2' : ''}>
    <dt className={cx(labelClass, 'flex flex-wrap items-center gap-1.5')}>
      {label}
      {edited ? <Badge tone="accent" className="normal-case tracking-normal">Admin edited</Badge> : null}
    </dt>
    <dd className={cx('mt-1 text-sm leading-relaxed text-ink', mono && 'break-all font-mono text-xs')}>{children}</dd>
    {edited ? (
      <p className="mt-1 text-[11px] leading-relaxed text-faint">
        Provider value: <span className="break-words">{provider || 'Not provided'}</span>
      </p>
    ) : null}
  </div>
);

const ListValue = ({ value }) => {
  if (!Array.isArray(value) || value.length === 0) {
    return <span className="text-muted">Not provided</span>;
  }
  return (
    <ul className="list-disc space-y-1 pl-4">
      {value.map((item, index) => (
        <li key={`${item}-${index}`} className="break-words">
          {item}
        </li>
      ))}
    </ul>
  );
};

const SafeLink = ({ value, label }) => {
  const href = safeHttpUrl(value);
  if (!href) {
    return <span className="text-muted">Not provided</span>;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (opens in a new tab)`}
      className="inline-flex max-w-full items-start gap-1.5 break-all font-medium text-forest underline-offset-4 hover:underline"
    >
      <span className="break-all">{value}</span>
      <ExternalLink size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
    </a>
  );
};

const DiscoveryJobDetail = ({
  open,
  record,
  onClose,
  onRefresh,
  detailLoading = false,
  detailError = '',
  actionError = '',
  actionBusy = '',
  suspended = false,
  onApprove,
  onReject,
  onReconsider,
  onSaveReview,
  onPublish,
}) => {
  const closeRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [discardIntent, setDiscardIntent] = useState('close');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const busy = Boolean(actionBusy);

  const requestClose = () => {
    if (confirmDiscard || confirmAction || suspended) return;
    if (editing && dirty) {
      setDiscardIntent('close');
      setConfirmDiscard(true);
      return;
    }
    onClose?.();
  };

  const containerRef = useDialogFocus(open, requestClose, closeRef);

  if (!open || !record) return null;

  const actions = getAvailableActions(record);
  const published = recordIsPublished(record);
  const jobId = publishedJobIdOf(record);
  const publish = record?.publish;
  const warnings = Array.isArray(record.duplicateWarnings) ? record.duplicateWarnings : [];
  const listingUrl = record.externalUrl || record.provenance?.originalListingUrl;
  const description = effectiveValue(record, 'description');
  const salaryEdited = isAdminEdited(record, 'salaryRange') || isAdminEdited(record, 'currency');
  const salaryProvider = [
    providerValue(record, 'salaryRange'),
    providerValue(record, 'currency'),
  ]
    .filter(Boolean)
    .join(' · ');

  const stopEditing = () => {
    if (!dirty) {
      setEditing(false);
      return;
    }
    setDiscardIntent('edit');
    setConfirmDiscard(true);
  };

  const discardChanges = () => {
    setConfirmDiscard(false);
    if (discardIntent === 'close') {
      onClose?.();
      return;
    }
    setEditing(false);
    setDirty(false);
  };

  const saveReview = async (payload) => {
    const updated = await onSaveReview?.(payload);
    setEditing(false);
    setDirty(false);
    return updated;
  };

  const runConfirmedAction = async (handler) => {
    const outcome = await handler?.();
    if (outcome !== false) setConfirmAction(null);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[80] flex justify-end bg-ink/45 backdrop-blur-sm"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !busy) requestClose();
        }}
      >
        <div
          ref={containerRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="discovery-detail-title"
          aria-describedby="discovery-detail-description"
          className="flex h-full w-full max-w-2xl flex-col border-l border-line bg-panel text-ink shadow-panel"
        >
          <header className="shrink-0 border-b border-line bg-panel px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">
                  <ShieldCheck size={13} aria-hidden="true" /> Discovery record
                </p>
                <h2
                  id="discovery-detail-title"
                  className="mt-1.5 break-words font-display text-xl font-semibold leading-tight tracking-tight text-ink sm:text-2xl"
                >
                  {displayValue(effectiveValue(record, 'title'), 'Untitled job')}
                </h2>
                <p id="discovery-detail-description" className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 size={13} aria-hidden="true" />
                    {displayValue(effectiveValue(record, 'company'), 'Company not provided')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={13} aria-hidden="true" />
                    {displayValue(effectiveValue(record, 'location'))}
                  </span>
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <ApprovalStatusBadge status={record.approvalStatus} />
                  <PublicationStatusBadge record={record} />
                  {detailLoading ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                      <Spinner size={12} /> Refreshing
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {onRefresh ? (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={detailLoading || busy}
                    aria-label="Refresh discovery record"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RefreshCw size={16} className={detailLoading ? 'animate-spin' : ''} aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  ref={closeRef}
                  type="button"
                  onClick={requestClose}
                  disabled={busy}
                  aria-label="Close discovery record"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
            {detailError ? (
              <Alert tone="error">
                {detailError}{' '}
                {onRefresh ? (
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="font-medium underline underline-offset-4 hover:text-ink"
                  >
                    Try again
                  </button>
                ) : null}
              </Alert>
            ) : null}

            {actionError ? <Alert tone="error">{actionError}</Alert> : null}

            {published ? (
              <Alert tone="success" icon={ShieldCheck}>
                <p className="font-medium">Published to the student job catalogue.</p>
                {jobId ? <p className="mt-1 break-all text-xs">OneEdu Job ID: {jobId}</p> : null}
                {publish?.publishedAt ? (
                  <p className="mt-1 text-xs">Published {formatDateTime(publish.publishedAt)}</p>
                ) : null}
                {publish?.publishedBy ? (
                  <p className="mt-0.5 break-all text-xs">Published by actor ID: {publish.publishedBy}</p>
                ) : null}
              </Alert>
            ) : null}

            {warnings.length ? (
              <Alert tone="warning" icon={AlertTriangle}>
                <p className="font-medium">Possible duplicates were found in the student job catalogue.</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {warnings.map((warning, index) => (
                    <li key={`${warning.type || 'warning'}-${warning.jobId || index}`}>
                      {warning.reason || 'A related catalogue job already exists.'}
                      {warning.jobId ? (
                        <span className="mt-0.5 block break-all text-xs">Job ID: {warning.jobId}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : null}

            <section aria-labelledby="discovery-provider-heading" className="space-y-3">
              <h3
                id="discovery-provider-heading"
                className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest"
              >
                Provider and provenance
              </h3>
              <dl className="grid gap-4 rounded-card border border-line bg-raised/35 p-4 sm:grid-cols-2">
                <DetailItem label="Provider">
                  {displayValue(record.provider || record.providerValues?.providerName)}
                </DetailItem>
                <DetailItem label="Source">{displayValue(sourceDisplayName(record))}</DetailItem>
                <DetailItem label="Provider ID" mono>
                  {displayValue(record.provenance?.providerId || record.metadata?.providerId)}
                </DetailItem>
                <DetailItem label="External ID" mono>
                  {displayValue(record.externalId || record.provenance?.externalId)}
                </DetailItem>
                <DetailItem label="Original listing URL" full>
                  <SafeLink value={listingUrl} label="Original listing" />
                </DetailItem>
                <DetailItem label="Provider published date">
                  {formatDateValue(record.publishedDate || record.provenance?.publishedDate)}
                </DetailItem>
                <DetailItem label="Discovered">
                  {formatDateTime(record.discoveredDate || record.provenance?.discoveredDate)}
                </DetailItem>
                <DetailItem label="Fetched">
                  {formatDateTime(record.provenance?.fetchedAt || record.metadata?.fetchedAt)}
                </DetailItem>
                <DetailItem label="Expiry">
                  {formatDateValue(effectiveValue(record, 'expiresAt'))}
                </DetailItem>
              </dl>
            </section>

            {editing ? (
              <section aria-labelledby="discovery-review-heading" className="space-y-3">
                <h3
                  id="discovery-review-heading"
                  className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest"
                >
                  Edit review values
                </h3>
                <DiscoveryReviewForm
                  key={`${record._id}-${record.review?.updatedAt || 'initial'}`}
                  record={record}
                  onSave={saveReview}
                  onCancel={stopEditing}
                  onDirtyChange={setDirty}
                />
              </section>
            ) : (
              <section aria-labelledby="discovery-job-heading" className="space-y-3">
                <h3
                  id="discovery-job-heading"
                  className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest"
                >
                  Job information
                </h3>
                <dl className="grid gap-4 rounded-card border border-line p-4 sm:grid-cols-2">
                  <DetailItem
                    label="Job title"
                    edited={isAdminEdited(record, 'title')}
                    provider={providerText(record, 'title')}
                    full
                  >
                    {displayValue(effectiveValue(record, 'title'), 'Not provided')}
                  </DetailItem>
                  <DetailItem
                    label="Company"
                    edited={isAdminEdited(record, 'company')}
                    provider={providerText(record, 'company')}
                  >
                    {displayValue(effectiveValue(record, 'company'), 'Not provided')}
                  </DetailItem>
                  <DetailItem
                    label="Location"
                    edited={isAdminEdited(record, 'location')}
                    provider={providerText(record, 'location')}
                  >
                    {displayValue(effectiveValue(record, 'location'))}
                  </DetailItem>
                  <DetailItem label="Employment type">{formatEmploymentType(record)}</DetailItem>
                  <DetailItem
                    label="Salary"
                    edited={salaryEdited}
                    provider={salaryProvider || 'Not provided'}
                  >
                    {formatSalary(record)}
                  </DetailItem>
                  <DetailItem
                    label="Expiry date"
                    edited={isAdminEdited(record, 'expiresAt')}
                    provider={formatDateValue(providerValue(record, 'expiresAt'))}
                  >
                    {formatDateValue(effectiveValue(record, 'expiresAt'))}
                  </DetailItem>
                  <DetailItem
                    label="Application URL"
                    edited={isAdminEdited(record, 'applicationUrl')}
                    provider={providerText(record, 'applicationUrl')}
                    full
                  >
                    <SafeLink value={effectiveValue(record, 'applicationUrl')} label="Application URL" />
                  </DetailItem>
                  <DetailItem
                    label="Requirements"
                    edited={isAdminEdited(record, 'requirements')}
                    provider={providerText(record, 'requirements')}
                    full
                  >
                    <ListValue value={effectiveValue(record, 'requirements')} />
                  </DetailItem>
                  <DetailItem
                    label="Preferred skills"
                    edited={isAdminEdited(record, 'preferredSkills')}
                    provider={providerText(record, 'preferredSkills')}
                    full
                  >
                    <ListValue value={effectiveValue(record, 'preferredSkills')} />
                  </DetailItem>
                  <DetailItem
                    label="Description"
                    edited={isAdminEdited(record, 'description')}
                    provider={providerText(record, 'description')}
                    full
                  >
                    {typeof description === 'string' && description.trim() ? (
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{description}</p>
                    ) : (
                      <span className="text-muted">Not provided</span>
                    )}
                  </DetailItem>
                </dl>
                {record.review?.updatedAt ? (
                  <p className="text-[11px] leading-relaxed text-faint">
                    Last review edit {formatDateTime(record.review.updatedAt)}
                    {record.review.updatedBy ? ` · actor ID ${record.review.updatedBy}` : ''}
                  </p>
                ) : null}
              </section>
            )}

            <section aria-labelledby="discovery-audit-heading" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id="discovery-audit-heading"
                  className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest"
                >
                  Audit history
                </h3>
                <Badge tone="neutral">
                  {record.auditHistory?.length || 0} {record.auditHistory?.length === 1 ? 'entry' : 'entries'}
                </Badge>
              </div>
              <DiscoveryAuditHistory entries={record.auditHistory || []} />
            </section>
          </div>

          {!editing ? (
            <footer className="shrink-0 border-t border-line bg-raised/50 px-5 py-4 sm:px-6">
              {published ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    <CheckCircle2 size={14} className="text-forest" aria-hidden="true" />
                    This record is published and cannot be reviewed or published again.
                  </p>
                  <Button variant="secondary" onClick={onClose}>
                    Close
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                  {actions.canReject ? (
                    <Button
                      variant="danger"
                      icon={XCircle}
                      onClick={() => setConfirmAction('reject')}
                      disabled={busy}
                    >
                      Reject
                    </Button>
                  ) : null}
                  {actions.canReconsider ? (
                    <Button
                      variant="secondary"
                      icon={RotateCcw}
                      onClick={() => setConfirmAction('reconsider')}
                      disabled={busy}
                    >
                      Reconsider
                    </Button>
                  ) : null}
                  {actions.canEdit ? (
                    <Button
                      variant="secondary"
                      icon={Pencil}
                      onClick={() => {
                        setEditing(true);
                        setDirty(false);
                      }}
                      disabled={busy}
                    >
                      Edit review
                    </Button>
                  ) : null}
                  {actions.canApprove ? (
                    <Button
                      icon={CheckCircle2}
                      loading={actionBusy === 'approve'}
                      onClick={onApprove}
                      disabled={busy && actionBusy !== 'approve'}
                    >
                      Approve
                    </Button>
                  ) : null}
                  {actions.canPublish ? (
                    <Button
                      icon={Send}
                      onClick={onPublish}
                      disabled={busy}
                    >
                      Publish
                    </Button>
                  ) : null}
                  {actions.canReconsider ? (
                    <p className="flex items-center gap-1.5 text-xs text-muted sm:order-first sm:mr-auto">
                      <CalendarDays size={13} aria-hidden="true" />
                      Reconsider returns this record to pending review.
                    </p>
                  ) : null}
                  {actions.canPublish ? (
                    <p className="flex items-center gap-1.5 text-xs text-muted sm:order-first sm:mr-auto">
                      <Link2 size={13} aria-hidden="true" />
                      Publishing is a separate, explicit action.
                    </p>
                  ) : null}
                </div>
              )}
            </footer>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard unsaved review changes?"
        description="The values you edited in this review form have not been saved. Closing now discards them."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={discardChanges}
        onCancel={() => setConfirmDiscard(false)}
      />

      <ConfirmDialog
        open={confirmAction === 'reject'}
        title="Reject this discovery record?"
        description="Rejecting removes the record from review consideration and deactivates it. No student-facing job is created or changed. You can reconsider the record later."
        confirmLabel="Reject record"
        cancelLabel="Keep record"
        tone="danger"
        loading={actionBusy === 'reject'}
        onConfirm={() => runConfirmedAction(onReject)}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === 'reconsider'}
        title="Reconsider this rejected record?"
        description="Reconsidering moves the record back to pending review. It does not approve or publish anything."
        confirmLabel="Reconsider record"
        cancelLabel="Cancel"
        tone="primary"
        loading={actionBusy === 'reconsider'}
        onConfirm={() => runConfirmedAction(onReconsider)}
        onCancel={() => setConfirmAction(null)}
      />
    </>
  );
};

export default DiscoveryJobDetail;
