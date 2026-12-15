import { useEffect, useState } from 'react';
import API from '../api/axios';
import CatalogueManagement from './CatalogueManagement';
import { Activity, Calendar, CheckCircle2, Eye, LogIn, MessageSquare, Star, Trash2, Users } from 'lucide-react';

const navigation = [
  { id: 'catalogue', label: 'Catalogue', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'loginLogs', label: 'Login Logs', icon: LogIn }
];

const AdminDashboard = () => {
  const [activeTab, setActiveTab] = useState('catalogue');
  const [data, setData] = useState({ feedback: [], loginLogs: [], users: [] });
  const [loginStats, setLoginStats] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingLog, setDeletingLog] = useState(null);

  const loadAdminData = async () => {
    setLoading(true);
    setError('');
    try {
      const [feedback, logs, loginStatsResult, users, userStatsResult] = await Promise.all([
        API.get('/admin/feedback'),
        API.get('/admin/login-logs'),
        API.get('/admin/login-logs-stats'),
        API.get('/admin/users'),
        API.get('/admin/user-stats')
      ]);
      setData({
        feedback: feedback.data.data || [],
        loginLogs: logs.data.data || [],
        users: users.data.data || []
      });
      setLoginStats(loginStatsResult.data.data);
      setUserStats(userStatsResult.data.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadAdminData(); }, []);

  const deleteLoginLog = async id => {
    if (!window.confirm('Delete this login log entry?')) return;
    setDeletingLog(id);
    setError('');
    try {
      await API.delete(`/admin/login-logs/${id}`);
      await loadAdminData();
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to delete the login log entry.');
    } finally {
      setDeletingLog(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pt-24 pb-32">
      <header className="mb-6">
        <h1 className="text-3xl font-extrabold text-stone-900">Admin Dashboard</h1>
      </header>
      {error && <div role="alert" className="mb-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Admin sections" className="flex gap-2 overflow-x-auto lg:flex-col">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? 'page' : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition ${activeTab === id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`}>
              <Icon size={17} /> {label}
            </button>
          ))}
        </nav>
        <main className="min-w-0">
          {activeTab === 'catalogue' && <CatalogueManagement />}
          {loading && activeTab !== 'catalogue' ? (
            <p className="py-10 text-center text-stone-500">Loading admin data…</p>
          ) : (
            <>
              {activeTab === 'users' && <UsersPanel users={data.users} stats={userStats} />}
              {activeTab === 'feedback' && <FeedbackPanel feedback={data.feedback} />}
              {activeTab === 'loginLogs' && <LoginLogsPanel logs={data.loginLogs} stats={loginStats} deletingLog={deletingLog} onDelete={deleteLoginLog} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
};

const UsersPanel = ({ users, stats }) => (
  <section className="space-y-5">
    <h2 className="text-xl font-bold text-stone-900">Registered Users</h2>
    {stats && <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      <Stat label="Total" value={stats.totalUsers} icon={<Users size={17} />} />
      <Stat label="Regular" value={stats.regularUsers} icon={<Eye size={17} />} />
      <Stat label="Admins" value={stats.adminUsers} icon={<CheckCircle2 size={17} />} />
      <Stat label="Today" value={stats.usersToday} icon={<Calendar size={17} />} />
      <Stat label="This week" value={stats.usersThisWeek} icon={<Activity size={17} />} />
    </div>}
    {users.length === 0 ? <EmptyState text="No users to display." /> : (
      <div className="overflow-x-auto rounded-md border border-stone-200 bg-white">
        <table className="w-full min-w-[650px] text-left text-sm">
          <thead className="bg-stone-100 text-xs uppercase text-stone-600"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Branch</th><th className="px-4 py-3">Joined</th></tr></thead>
          <tbody className="divide-y divide-stone-100">{users.map(user => <tr key={user._id}>
            <td className="px-4 py-3 font-medium text-stone-900">{user.name}</td><td className="px-4 py-3">{user.email}</td>
            <td className="px-4 py-3">{user.role}</td><td className="px-4 py-3">{user.stream?.name || 'Not selected'}</td>
            <td className="px-4 py-3">{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td>
          </tr>)}</tbody>
        </table>
      </div>
    )}
  </section>
);

const FeedbackPanel = ({ feedback }) => (
  <section className="space-y-4">
    <h2 className="text-xl font-bold text-stone-900">User Feedback</h2>
    {feedback.length === 0 ? <EmptyState text="No feedback received yet." /> : feedback.map(item => (
      <article key={item._id} className="rounded-md border border-stone-200 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <div><h3 className="font-semibold text-stone-900">{item.user?.name || 'Anonymous'}</h3><time className="text-xs text-stone-500">{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}</time></div>
          <div aria-label={`${item.rating || 0} out of 5 stars`} className="flex text-amber-500">
            {Array.from({ length: 5 }, (_, index) => <Star key={`${item._id}-star-${index}`} size={15} fill={index < (item.rating || 0) ? 'currentColor' : 'none'} />)}
          </div>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-stone-700">{item.comment}</p>
      </article>
    ))}
  </section>
);

const LoginLogsPanel = ({ logs, stats, deletingLog, onDelete }) => (
  <section className="space-y-5">
    <h2 className="text-xl font-bold text-stone-900">Login Logs</h2>
    {stats && <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      <Stat label="Events" value={stats.totalLogins} icon={<Activity size={17} />} />
      <Stat label="Successful" value={stats.successfulLogins} icon={<CheckCircle2 size={17} />} />
      <Stat label="Failed" value={stats.failedLogins} icon={<Eye size={17} />} />
      <Stat label="Unique users" value={stats.uniqueUsers} icon={<Users size={17} />} />
      <Stat label="This week" value={stats.loginsLastWeek} icon={<Calendar size={17} />} />
    </div>}
    {logs.length === 0 ? <EmptyState text="No login log entries." /> : (
      <div className="overflow-x-auto rounded-md border border-stone-200 bg-white">
        <table className="w-full min-w-[750px] text-left text-sm">
          <thead className="bg-stone-100 text-xs uppercase text-stone-600"><tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">IP</th><th className="px-4 py-3">Time</th><th className="px-4 py-3" /></tr></thead>
          <tbody className="divide-y divide-stone-100">{logs.map(log => <tr key={log._id}>
            <td className="px-4 py-3">{log.userName || 'Unknown'}</td><td className="px-4 py-3">{log.email}</td><td className="px-4 py-3">{log.status}</td>
            <td className="px-4 py-3">{log.ipAddress || '—'}</td><td className="px-4 py-3">{log.loginTime ? new Date(log.loginTime).toLocaleString() : '—'}</td>
            <td className="px-4 py-3 text-right"><button type="button" title="Delete log" disabled={deletingLog === log._id} onClick={() => void onDelete(log._id)} className="rounded border border-stone-300 p-2 text-stone-600 hover:bg-stone-100 disabled:opacity-50"><Trash2 size={15} /></button></td>
          </tr>)}</tbody>
        </table>
      </div>
    )}
  </section>
);

const Stat = ({ label, value, icon }) => (
  <div className="rounded-md border border-stone-200 bg-white p-4">
    <div className="flex items-center gap-2 text-xs font-semibold uppercase text-stone-500">{icon}{label}</div>
    <div className="mt-2 text-2xl font-bold text-stone-900">{value ?? 0}</div>
  </div>
);

const EmptyState = ({ text }) => <div className="rounded-md border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">{text}</div>;

export default AdminDashboard;
