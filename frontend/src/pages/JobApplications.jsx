import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
} from '../components/ui';
import { cx, formatDate, friendlyError } from '../lib/styles';
import { salaryRangeLabel } from './searchResultUtils';

const statusConfig = {
  applied: { label: 'Applied', tone: 'info', icon: Clock },
  interviewing: { label: 'Interviewing', tone: 'warning', icon: AlertCircle },
  offered: { label: 'Offered', tone: 'success', icon: CheckCircle2 },
  rejected: { label: 'Rejected', tone: 'danger', icon: XCircle },
  withdrawn: { label: 'Withdrawn', tone: 'neutral', icon: XCircle },
};

const statusOrder = ['applied', 'interviewing', 'offered', 'rejected', 'withdrawn'];

const ApplicationsSkeleton = () => (
  <div className="space-y-6" aria-label="Loading applications">
    <Skeleton className="h-10 w-64 max-w-full" />
    <div className="grid gap-4 border-y border-line py-6 sm:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-14" />
      ))}
    </div>
    <div className="space-y-3">
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-24" />
      ))}
    </div>
  </div>
);

const JobApplications = () => {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [withdrawing, setWithdrawing] = useState(false);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await API.get('/user/jobs/applications');
      setApplications(data?.data || []);
    } catch (err) {
      setApplications([]);
      setError(friendlyError(err, 'Unable to load your applications. Please try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  const counts = useMemo(() => {
    const base = { all: applications.length, applied: 0, interviewing: 0, offered: 0, rejected: 0, withdrawn: 0 };
    for (const application of applications) {
      if (Object.hasOwn(base, application.status) && application.status !== 'all') {
        base[application.status] += 1;
      }
    }
    return base;
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const query = search.trim().toLowerCase();
    return applications.filter((application) => {
      if (statusFilter !== 'all' && application.status !== statusFilter) return false;
      if (!query) return true;
      const job = application.job || {};
      return [job.title, job.company, job.location, application.notes]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [applications, search, statusFilter]);

  const confirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setWithdrawing(true);
    setMessage(null);
    const target = withdrawTarget;
    try {
      await API.put(`/user/jobs/applications/${target._id}`, { status: 'withdrawn' });
      setApplications((prev) =>
        prev.map((application) =>
          application._id === target._id ? { ...application, status: 'withdrawn' } : application
        )
      );
      setMessage({
        tone: 'success',
        text: `Withdrew your application for ${target.job?.title || 'this role'}. You can still view the listing below.`,
      });
      setWithdrawTarget(null);
    } catch (err) {
      setMessage({
        tone: 'error',
        text: friendlyError(err, 'Failed to withdraw this application. Please try again.'),
      });
      setWithdrawTarget(null);
    } finally {
      setWithdrawing(false);
    }
  };

  const closeWithdrawDialog = useCallback(() => {
    if (!withdrawing) setWithdrawTarget(null);
  }, [withdrawing]);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
  };

  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';
  const activeCount = counts.applied + counts.interviewing;

  return (
    <PageTransition>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Applications</p>
            <h1 className="mt-3 font-display text-[2.2rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[2.7rem]">
              Your application tracker.
            </h1>
            <p className="mt-3 text-pretty text-sm leading-relaxed text-muted sm:text-base">
              Every role you have applied to, its current status and the job details behind it.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button as={Link} to="/resume" variant="secondary" icon={FileText}>
              Resume builder
            </Button>
            <Button as={Link} to="/search" icon={Search}>
              Find jobs
            </Button>
          </div>
        </header>

        {message ? (
          <Alert tone={message.tone} onDismiss={() => setMessage(null)} className="mt-6">
            {message.text}
          </Alert>
        ) : null}

        {loading ? (
          <div className="mt-8">
            <ApplicationsSkeleton />
          </div>
        ) : error ? (
          <div className="mt-8">
            <ErrorState title="Applications unavailable" message={error} onRetry={() => void loadApplications()} />
          </div>
        ) : applications.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={Briefcase}
              title="No applications yet"
              description="Search open roles that match your skills and submit your first application. It will appear here with its status."
              action={
                <Button as={Link} to="/search" icon={Search}>
                  Browse jobs
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {/* Status summary */}
            <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-6 sm:grid-cols-4">
              {[
                { label: 'Total applications', value: counts.all, hint: 'All roles applied to' },
                { label: 'Active', value: activeCount, hint: `${counts.applied} applied · ${counts.interviewing} interviewing` },
                { label: 'Interviews', value: counts.interviewing, hint: 'Currently interviewing' },
                { label: 'Offers', value: counts.offered, hint: `${counts.rejected} rejected · ${counts.withdrawn} withdrawn` },
              ].map((stat) => (
                <div key={stat.label}>
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">{stat.label}</dt>
                  <dd className="mt-1.5 font-display text-[1.8rem] font-semibold leading-none text-ink tabular">
                    {stat.value}
                  </dd>
                  <p className="mt-1.5 truncate text-[11px] text-faint">{stat.hint}</p>
                </div>
              ))}
            </dl>

            {/* Filters */}
            <div className="mt-6 flex flex-col gap-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:max-w-sm">
                  <Search
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
                    aria-hidden="true"
                  />
                  <label htmlFor="application-search" className="sr-only">
                    Search applications
                  </label>
                  <Input
                    id="application-search"
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by role, company or location"
                    className="pl-10"
                  />
                </div>
                {hasFilters ? (
                  <Button variant="ghost" size="sm" onClick={clearFilters} icon={RefreshCw}>
                    Clear filters
                  </Button>
                ) : (
                  <p className="text-[11px] text-faint">
                    Showing all {applications.length} application{applications.length === 1 ? '' : 's'}
                  </p>
                )}
              </div>

              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by status">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  aria-pressed={statusFilter === 'all'}
                  className={cx(
                    'inline-flex shrink-0 items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
                    statusFilter === 'all'
                      ? 'border-forest/35 bg-forest/[0.07] text-forest'
                      : 'border-line bg-panel text-muted hover:border-forest/25 hover:text-ink'
                  )}
                >
                  All
                  <span className="tabular text-[11px] opacity-70">{counts.all}</span>
                </button>
                {statusOrder.map((status) => {
                  const config = statusConfig[status];
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      aria-pressed={statusFilter === status}
                      className={cx(
                        'inline-flex shrink-0 items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
                        statusFilter === status
                          ? 'border-forest/35 bg-forest/[0.07] text-forest'
                          : 'border-line bg-panel text-muted hover:border-forest/25 hover:text-ink'
                      )}
                    >
                      {config.label}
                      <span className="tabular text-[11px] opacity-70">{counts[status]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredApplications.length === 0 ? (
              <EmptyState
                className="mt-8"
                icon={Search}
                title="No applications match these filters"
                description="Try a different search term or show applications in every status."
                action={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <ul className="mt-8 divide-y divide-line border-y border-line">
                {filteredApplications.map((application) => {
                  const job = application.job || null;
                  const config = statusConfig[application.status] || statusConfig.applied;
                  const StatusIcon = config.icon;
                  const appliedDate = formatDate(application.appliedDate || application.createdAt);
                  return (
                    <li key={application._id} className="grid gap-4 py-6 lg:grid-cols-[1fr_15rem] lg:gap-8">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={config.tone} icon={StatusIcon}>
                            {config.label}
                          </Badge>
                          {job && job.isActive === false ? <Badge tone="warning">Listing closed</Badge> : null}
                          <span className="inline-flex items-center gap-1.5 text-[11px] text-faint">
                            <Calendar size={11} aria-hidden="true" /> Applied {appliedDate}
                          </span>
                        </div>

                        <h2 className="mt-2.5 font-display text-xl font-semibold leading-snug text-ink">
                          {job?.title || 'Job no longer available'}
                        </h2>
                        <p className="mt-1 text-[13px] font-medium text-forest">
                          {job?.company || 'Company unavailable'}
                        </p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} aria-hidden="true" />
                            {job?.location || 'Location not listed'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Briefcase size={11} aria-hidden="true" />
                            {salaryRangeLabel(job)}
                          </span>
                        </p>

                        {job?.requirements?.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {job.requirements.slice(0, 4).map((skill) => (
                              <Badge key={skill} tone="neutral">
                                {skill}
                              </Badge>
                            ))}
                            {job.requirements.length > 4 ? (
                              <Badge tone="neutral">+{job.requirements.length - 4}</Badge>
                            ) : null}
                          </div>
                        ) : null}

                        {application.notes ? (
                          <div className="mt-3 border-l border-line pl-3">
                            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                              <FileText size={11} aria-hidden="true" /> Notes
                            </p>
                            <p className="mt-1 whitespace-pre-wrap text-pretty text-[13px] leading-relaxed text-muted">
                              {application.notes}
                            </p>
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-row flex-wrap items-start gap-2 lg:flex-col lg:items-stretch lg:border-l lg:border-line lg:pl-6">
                        {job?.link ? (
                          <Button
                            as="a"
                            href={job.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            variant="secondary"
                            size="sm"
                            icon={ExternalLink}
                          >
                            View job
                          </Button>
                        ) : (
                          <span className="text-[11px] text-faint">Job link unavailable</span>
                        )}
                        {application.status === 'applied' ? (
                          <Button
                            variant="danger"
                            size="sm"
                            icon={XCircle}
                            onClick={() => setWithdrawTarget(application)}
                          >
                            Withdraw
                          </Button>
                        ) : null}
                        <Link
                          to="/resume"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-faint underline-offset-4 transition-colors hover:text-ink hover:underline lg:mt-1"
                        >
                          Prepare resume
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(withdrawTarget)}
        title="Withdraw this application?"
        description={
          withdrawTarget
            ? `Your application for ${withdrawTarget.job?.title || 'this role'}${
                withdrawTarget.job?.company ? ` at ${withdrawTarget.job.company}` : ''
              } will be marked as withdrawn. This cannot be undone from here.`
            : ''
        }
        confirmLabel="Withdraw application"
        cancelLabel="Keep application"
        tone="danger"
        loading={withdrawing}
        onConfirm={() => void confirmWithdraw()}
        onCancel={closeWithdrawDialog}
      />
    </PageTransition>
  );
};

export default JobApplications;
