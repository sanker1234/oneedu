import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Briefcase,
  Calendar,
  CheckCircle2,
  Eye,
  LogIn,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Skeleton,
  Spinner,
} from '../components/ui';
import { cx, formatDate, friendlyError } from '../lib/styles';
import CatalogueManagement from './CatalogueManagement';

const navigation = [
  {
    id: 'catalogue',
    label: 'Catalogue',
    description: 'Branches, specializations, roles, courses, certifications, jobs and change history.',
    icon: Activity,
  },
  {
    id: 'users',
    label: 'Users',
    description: 'Registered accounts, roles and branch selections.',
    icon: Users,
  },
  {
    id: 'feedback',
    label: 'Feedback',
    description: 'Ratings and comments submitted by learners.',
    icon: MessageSquare,
  },
  {
    id: 'loginLogs',
    label: 'Login logs',
    description: 'Recent sign-in events and access history.',
    icon: LogIn,
  },
];

const StatStrip = ({ items }) => (
  <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-5 sm:grid-cols-3 xl:grid-cols-5">
    {items.map(({ label, value, icon: Icon }) => (
      <div key={label}>
        <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
          {Icon ? <Icon size={12} aria-hidden="true" /> : null}
          {label}
        </dt>
        <dd className="mt-1.5 font-display text-[1.7rem] font-semibold leading-none tracking-tight text-ink tabular">
          {value ?? 0}
        </dd>
      </div>
    ))}
  </dl>
);

const AdminPanelSkeleton = () => (
  <div className="space-y-6" aria-label="Loading admin data">
    <Skeleton className="h-8 w-56" />
    <div className="grid grid-cols-2 gap-4 border-y border-line py-6 sm:grid-cols-3 xl:grid-cols-5">
      {[0, 1, 2, 3, 4].map((item) => (
        <Skeleton key={item} className="h-14" />
      ))}
    </div>
    <Skeleton className="h-72" />
  </div>
);

const PanelHeading = ({ id, title, description, aside }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h2 id={id} className="font-display text-2xl font-semibold tracking-tight text-ink">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted">{description}</p>
    </div>
    {aside}
  </div>
);

const UsersPanel = ({ users, stats }) => (
  <section className="space-y-6" aria-labelledby="admin-users-heading">
    <PanelHeading
      id="admin-users-heading"
      title="Registered users"
      description="Every account created on OneEdu, most recent first."
      aside={
        <Badge tone="neutral">
          {users.length} {users.length === 1 ? 'user' : 'users'}
        </Badge>
      }
    />

    {stats ? (
      <StatStrip
        items={[
          { label: 'Total users', value: stats.totalUsers, icon: Users },
          { label: 'Students', value: stats.regularUsers, icon: Eye },
          { label: 'Admins', value: stats.adminUsers, icon: ShieldCheck },
          { label: 'Joined today', value: stats.usersToday, icon: Calendar },
          { label: 'Joined this week', value: stats.usersThisWeek, icon: Activity },
        ]}
      />
    ) : null}

    {users.length === 0 ? (
      <EmptyState
        icon={Users}
        title="No users to display"
        description="Registered accounts will appear here as soon as people sign up."
      />
    ) : (
      <div className="overflow-x-auto border-y border-line">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-[10px] uppercase tracking-[0.14em] text-faint">
            <tr>
              <th scope="col" className="py-3 pr-4 font-semibold">Name</th>
              <th scope="col" className="py-3 pr-4 font-semibold">Email</th>
              <th scope="col" className="py-3 pr-4 font-semibold">Role</th>
              <th scope="col" className="py-3 pr-4 font-semibold">Branch</th>
              <th scope="col" className="py-3 font-semibold">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((user) => (
              <tr key={user._id} className="transition-colors hover:bg-ink/[0.02]">
                <td className="py-3.5 pr-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={user.name} src={user.avatar} size="sm" />
                    <span className="font-medium text-ink">{user.name}</span>
                  </div>
                </td>
                <td className="py-3.5 pr-4 text-muted">{user.email}</td>
                <td className="py-3.5 pr-4">
                  <Badge tone={user.role === 'admin' ? 'accent' : 'neutral'} className="capitalize">
                    {user.role}
                  </Badge>
                </td>
                <td className="max-w-[14rem] truncate py-3.5 pr-4 text-muted">
                  {user.stream?.name || 'Not selected'}
                </td>
                <td className="whitespace-nowrap py-3.5 text-muted">{formatDate(user.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </section>
);

const FeedbackPanel = ({ feedback }) => {
  const averageRating =
    feedback.length > 0
      ? (feedback.reduce((sum, item) => sum + (Number(item.rating) || 0), 0) / feedback.length).toFixed(1)
      : null;

  return (
    <section className="space-y-6" aria-labelledby="admin-feedback-heading">
      <PanelHeading
        id="admin-feedback-heading"
        title="User feedback"
        description="Ratings and comments shared by learners."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            {averageRating ? <Badge tone="warning">Average {averageRating} / 5</Badge> : null}
            <Badge tone="neutral">
              {feedback.length} {feedback.length === 1 ? 'response' : 'responses'}
            </Badge>
          </div>
        }
      />

      {feedback.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No feedback received yet"
          description="Responses submitted through the feedback page will appear here."
        />
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {feedback.map((item) => {
            const rating = Number(item.rating) || 0;
            return (
              <li key={item._id} className="py-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={item.user?.name || 'Anonymous'} size="sm" />
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-medium text-ink">{item.user?.name || 'Anonymous'}</h3>
                      <p className="mt-0.5 truncate text-xs text-faint">
                        {item.user?.email || 'Account no longer available'}
                        {item.createdAt ? ` · ${formatDate(item.createdAt)}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div aria-label={`${rating} out of 5 stars`} className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }, (_, index) => (
                        <Star
                          key={`${item._id}-star-${index}`}
                          size={14}
                          aria-hidden="true"
                          fill={index < rating ? 'currentColor' : 'none'}
                          className={index < rating ? 'text-brass' : 'text-faint'}
                        />
                      ))}
                    </div>
                    <span className="tabular text-xs text-faint">{rating}/5</span>
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap text-pretty text-sm leading-relaxed text-muted">
                  {item.comment}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

const LoginLogsPanel = ({ logs, stats, deletingLog, onDelete }) => {
  const statusTone = (status) => {
    if (status === 'success') return 'success';
    if (status === 'failed') return 'danger';
    return 'neutral';
  };

  return (
    <section className="space-y-6" aria-labelledby="admin-logs-heading">
      <PanelHeading
        id="admin-logs-heading"
        title="Login logs"
        description="The 100 most recent sign-in events, newest first."
        aside={
          <Badge tone="neutral">
            {logs.length} {logs.length === 1 ? 'entry' : 'entries'}
          </Badge>
        }
      />

      {stats ? (
        <StatStrip
          items={[
            { label: 'Total events', value: stats.totalLogins, icon: Activity },
            { label: 'Successful', value: stats.successfulLogins, icon: CheckCircle2 },
            { label: 'Failed', value: stats.failedLogins, icon: XCircle },
            { label: 'Unique users', value: stats.uniqueUsers, icon: Users },
            { label: 'Successful · last 7 days', value: stats.loginsLastWeek, icon: Calendar },
          ]}
        />
      ) : null}

      {logs.length === 0 ? (
        <EmptyState
          icon={LogIn}
          title="No login log entries"
          description="Sign-in activity will be recorded here as users access their accounts."
        />
      ) : (
        <div className="overflow-x-auto border-y border-line">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="text-[10px] uppercase tracking-[0.14em] text-faint">
              <tr>
                <th scope="col" className="py-3 pr-4 font-semibold">Name</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Email</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Status</th>
                <th scope="col" className="py-3 pr-4 font-semibold">IP address</th>
                <th scope="col" className="py-3 pr-4 font-semibold">Time</th>
                <th scope="col" className="py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {logs.map((log) => (
                <tr key={log._id} className="transition-colors hover:bg-ink/[0.02]">
                  <td className="py-3.5 pr-4 font-medium text-ink">{log.userName || 'Unknown'}</td>
                  <td className="py-3.5 pr-4 text-muted">{log.email || '—'}</td>
                  <td className="py-3.5 pr-4">
                    <Badge tone={statusTone(log.status)} className="capitalize">
                      {log.status || 'unknown'}
                    </Badge>
                  </td>
                  <td className="whitespace-nowrap py-3.5 pr-4 font-mono text-xs text-muted">
                    {log.ipAddress || '—'}
                  </td>
                  <td className="whitespace-nowrap py-3.5 pr-4 text-muted">
                    {log.loginTime
                      ? new Date(log.loginTime).toLocaleString(undefined, {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'}
                  </td>
                  <td className="py-3.5 text-right">
                    <button
                      type="button"
                      title="Delete log entry"
                      aria-label={`Delete login log for ${log.userName || log.email || 'unknown user'}`}
                      disabled={deletingLog === log._id}
                      onClick={() => onDelete(log)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted transition-colors hover:border-clay/40 hover:bg-clay/10 hover:text-clay disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {deletingLog === log._id ? (
                        <Spinner size={14} />
                      ) : (
                        <Trash2 size={15} aria-hidden="true" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

const AdminDashboard = () => {
  const [activeTab, setActiveTab] = useState('catalogue');
  const [data, setData] = useState({ feedback: [], loginLogs: [], users: [] });
  const [loginStats, setLoginStats] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmLog, setConfirmLog] = useState(null);
  const [deletingLog, setDeletingLog] = useState(false);

  const loadAdminData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      API.get('/admin/feedback'),
      API.get('/admin/login-logs'),
      API.get('/admin/login-logs-stats'),
      API.get('/admin/users'),
      API.get('/admin/user-stats'),
    ]);
    const [feedbackResult, logsResult, loginStatsResult, usersResult, userStatsResult] = results;
    const failures = [];

    if (feedbackResult.status === 'fulfilled') {
      setData((prev) => ({ ...prev, feedback: feedbackResult.value?.data?.data || [] }));
    } else {
      failures.push(friendlyError(feedbackResult.reason, 'Feedback could not be loaded.'));
    }

    if (logsResult.status === 'fulfilled') {
      setData((prev) => ({ ...prev, loginLogs: logsResult.value?.data?.data || [] }));
    } else {
      failures.push(friendlyError(logsResult.reason, 'Login logs could not be loaded.'));
    }

    if (loginStatsResult.status === 'fulfilled') {
      setLoginStats(loginStatsResult.value?.data?.data || null);
    } else {
      failures.push(friendlyError(loginStatsResult.reason, 'Login statistics could not be loaded.'));
    }

    if (usersResult.status === 'fulfilled') {
      setData((prev) => ({ ...prev, users: usersResult.value?.data?.data || [] }));
    } else {
      failures.push(friendlyError(usersResult.reason, 'Users could not be loaded.'));
    }

    if (userStatsResult.status === 'fulfilled') {
      setUserStats(userStatsResult.value?.data?.data || null);
    } else {
      failures.push(friendlyError(userStatsResult.reason, 'User statistics could not be loaded.'));
    }

    if (failures.length > 0) setError(failures.join(' '));
    if (!silent) setLoading(false);
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const confirmDelete = async () => {
    if (!confirmLog) return;
    const target = confirmLog;
    setDeletingLog(true);
    setError('');
    setNotice('');
    try {
      await API.delete(`/admin/login-logs/${target._id}`);
      setConfirmLog(null);
      setNotice(`Deleted the login log entry for ${target.userName || target.email || 'this user'}.`);
      await loadAdminData({ silent: true });
    } catch (requestError) {
      setError(friendlyError(requestError, 'Unable to delete the login log entry.'));
      setConfirmLog(null);
    } finally {
      setDeletingLog(false);
    }
  };

  const closeDeleteDialog = useCallback(() => {
    if (!deletingLog) setConfirmLog(null);
  }, [deletingLog]);

  const activeItem = navigation.find((item) => item.id === activeTab);

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <header className="flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">
              <ShieldCheck size={13} aria-hidden="true" /> Administration
            </p>
            <h1 className="mt-3 font-display text-[2.1rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[2.5rem]">
              Admin console.
            </h1>
            <p className="mt-3 text-pretty text-sm leading-relaxed text-muted">
              Maintain the OneEdu catalogue and review accounts, feedback and sign-in activity.
            </p>
          </div>
          <Button
            variant="secondary"
            icon={RefreshCw}
            loading={loading}
            onClick={() => void loadAdminData()}
          >
            Refresh data
          </Button>
        </header>

        <div className="mt-8 grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav
            aria-label="Admin sections"
            className="flex gap-1 overflow-x-auto border-y border-line py-1 lg:sticky lg:top-6 lg:flex-col lg:gap-0.5 lg:self-start lg:border-y-0 lg:border-l lg:py-0 lg:pl-0"
          >
            {navigation.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={activeTab === id ? 'page' : undefined}
                className={cx(
                  'inline-flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-[13px] font-medium transition-colors lg:w-full',
                  activeTab === id
                    ? 'border-l-2 border-forest bg-forest/[0.06] text-forest'
                    : 'border-l-2 border-transparent text-muted hover:bg-ink/[0.03] hover:text-ink'
                )}
              >
                <Icon size={15} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            ))}
            <div className="flex shrink-0 items-center lg:mt-2 lg:block lg:border-t lg:border-line lg:pt-2">
              <p className="hidden px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint lg:block">
                Discovery
              </p>
              <Link
                to="/admin/discovery"
                className="inline-flex shrink-0 items-center gap-2.5 rounded-md border-l-2 border-transparent px-3 py-2.5 text-left text-[13px] font-medium text-muted transition-colors hover:bg-ink/[0.03] hover:text-ink lg:w-full"
              >
                <Briefcase size={15} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">Job review</span>
              </Link>
            </div>
          </nav>

          <div className="min-w-0">
            <p className="hidden text-xs leading-relaxed text-faint lg:block">
              {activeItem?.description}
            </p>

            <div className="mt-0 space-y-5 lg:mt-6">
              {notice ? (
                <Alert tone="success" onDismiss={() => setNotice('')}>
                  {notice}
                </Alert>
              ) : null}

              {error ? (
                <Alert tone="error" onDismiss={() => setError('')}>
                  {error}{' '}
                  <button
                    type="button"
                    onClick={() => void loadAdminData()}
                    className="font-medium underline underline-offset-4 hover:text-ink"
                  >
                    Try again
                  </button>
                </Alert>
              ) : null}

              {activeTab === 'catalogue' ? (
                <CatalogueManagement />
              ) : loading ? (
                <AdminPanelSkeleton />
              ) : (
                <>
                  {activeTab === 'users' ? <UsersPanel users={data.users} stats={userStats} /> : null}
                  {activeTab === 'feedback' ? <FeedbackPanel feedback={data.feedback} /> : null}
                  {activeTab === 'loginLogs' ? (
                    <LoginLogsPanel
                      logs={data.loginLogs}
                      stats={loginStats}
                      deletingLog={deletingLog ? confirmLog?._id || null : null}
                      onDelete={(log) => {
                        setNotice('');
                        setConfirmLog(log);
                      }}
                    />
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmLog)}
        title="Delete this login log entry?"
        description={
          confirmLog
            ? `This permanently removes the ${confirmLog.status || 'recorded'} sign-in record for ${
                confirmLog.userName || confirmLog.email || 'this user'
              }. It cannot be undone.`
            : ''
        }
        confirmLabel="Delete entry"
        cancelLabel="Keep entry"
        tone="danger"
        loading={deletingLog}
        onConfirm={() => void confirmDelete()}
        onCancel={closeDeleteDialog}
      />
    </PageTransition>
  );
};

export default AdminDashboard;
