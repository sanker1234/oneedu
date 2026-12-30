import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import API from '../api/axios';
import { Skeleton } from './ui';
import { cx, friendlyError } from '../lib/styles';

const typeIcons = {
  interview_reminder: Clock,
  job_deadline: AlertTriangle,
  certification_suggestion: CheckCircle2,
  career_tip: Info,
  application_update: Check,
  skill_reminder: Bell,
};

const priorityBorder = {
  urgent: 'border-l-clay',
  high: 'border-l-ember',
  medium: 'border-l-brass',
  low: 'border-l-forest',
};

const formatTimeAgo = (date) => {
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  const diffInMinutes = Math.floor((Date.now() - parsed.getTime()) / 60000);
  if (diffInMinutes < 1) return 'Just now';
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 7) return `${diffInDays}d ago`;
  return parsed.toLocaleDateString();
};

const NotificationCenter = () => {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await API.get('/notifications?limit=10');
      setNotifications(response.data?.data || []);
    } catch (err) {
      setLoadError(friendlyError(err, 'Unable to load notifications.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const response = await API.get('/notifications/unread-count');
      setUnreadCount(response.data?.data?.unreadCount || 0);
    } catch (err) {
      console.error('Unread count error:', err);
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    void fetchUnreadCount();
  }, [fetchNotifications, fetchUnreadCount]);

  useEffect(() => {
    if (!showDropdown) return undefined;
    const onPointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setShowDropdown(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showDropdown]);

  const markAsRead = async (notificationId) => {
    setBusyId(notificationId);
    setActionError('');
    try {
      await API.put(`/notifications/${notificationId}/read`);
      setNotifications((prev) => prev.map((item) => (item._id === notificationId ? { ...item, isRead: true } : item)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setActionError(friendlyError(err, 'Could not mark this notification as read.'));
    } finally {
      setBusyId(null);
    }
  };

  const markAllAsRead = async () => {
    setMarkingAll(true);
    setActionError('');
    try {
      await API.put('/notifications/mark-all-read');
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      setActionError(friendlyError(err, 'Could not mark all notifications as read.'));
    } finally {
      setMarkingAll(false);
    }
  };

  const deleteNotification = async (notificationId) => {
    setBusyId(notificationId);
    setActionError('');
    try {
      await API.delete(`/notifications/${notificationId}`);
      const removed = notifications.find((item) => item._id === notificationId);
      setNotifications((prev) => prev.filter((item) => item._id !== notificationId));
      if (removed && !removed.isRead) setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setActionError(friendlyError(err, 'Could not delete this notification.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setShowDropdown((open) => !open)}
        className="relative flex h-9 w-9 items-center justify-center rounded-md border border-line bg-panel text-ink/75 transition-colors hover:border-forest/35 hover:text-ink"
        title="Notifications"
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={showDropdown}
        aria-haspopup="true"
      >
        <Bell size={17} aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ember px-1 text-[10px] font-bold leading-none text-ink">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {showDropdown ? (
        <div className="fixed inset-x-3 top-[4.25rem] z-[60] overflow-hidden rounded-card border border-line bg-panel shadow-panel sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[24rem]">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
            <div>
              <h3 className="font-display text-base font-semibold text-ink">Notifications</h3>
              <p className="mt-0.5 text-xs text-faint">
                {unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}
              </p>
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAllAsRead()}
                disabled={markingAll}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-forest transition-colors hover:bg-forest/[0.07] disabled:opacity-50"
              >
                {markingAll ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
                Mark all read
              </button>
            ) : null}
          </div>

          {actionError ? (
            <p role="alert" className="border-b border-clay/25 bg-clay/[0.08] px-4 py-2.5 text-xs leading-relaxed text-clay">
              {actionError}
            </p>
          ) : null}

          <div className="max-h-[24rem] overflow-y-auto">
            {loading ? (
              <div className="space-y-4 p-4" aria-label="Loading notifications">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="flex gap-3">
                    <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3 w-full" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loadError ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-clay">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void fetchNotifications()}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-forest hover:underline"
                >
                  <RefreshCw size={12} aria-hidden="true" /> Try again
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <Bell size={22} className="mx-auto mb-3 text-faint" aria-hidden="true" />
                <p className="text-sm font-medium text-ink">No notifications yet</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Updates about applications, deadlines and learning will appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line/70">
                {notifications.map((notification) => {
                  const Icon = typeIcons[notification.type] || Bell;
                  const isBusy = busyId === notification._id;
                  const internal = typeof notification.actionUrl === 'string' && notification.actionUrl.startsWith('/');
                  return (
                    <li
                      key={notification._id}
                      className={cx(
                        'border-l-2 px-4 py-3.5 transition-colors',
                        priorityBorder[notification.priority] || 'border-l-transparent',
                        notification.isRead ? 'bg-transparent' : 'bg-forest/[0.035]'
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-muted">
                          <Icon size={15} aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className={cx('text-sm leading-snug', notification.isRead ? 'font-medium text-ink/80' : 'font-semibold text-ink')}>
                              {notification.title}
                            </h4>
                            <div className="flex shrink-0 items-center gap-0.5">
                              {!notification.isRead ? (
                                <button
                                  type="button"
                                  onClick={() => void markAsRead(notification._id)}
                                  disabled={isBusy}
                                  className="rounded-md p-1.5 text-muted transition-colors hover:bg-forest/[0.07] hover:text-forest disabled:opacity-50"
                                  title="Mark as read"
                                  aria-label={`Mark "${notification.title}" as read`}
                                >
                                  {isBusy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => void deleteNotification(notification._id)}
                                disabled={isBusy}
                                className="rounded-md p-1.5 text-muted transition-colors hover:bg-clay/10 hover:text-clay disabled:opacity-50"
                                title="Delete notification"
                                aria-label={`Delete "${notification.title}"`}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-muted">{notification.message}</p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-[11px] text-faint">
                              {!notification.isRead ? <span className="h-1.5 w-1.5 rounded-full bg-ember" aria-hidden="true" /> : null}
                              {formatTimeAgo(notification.createdAt)}
                            </span>
                            {notification.actionUrl ? (
                              internal ? (
                                <Link
                                  to={notification.actionUrl}
                                  onClick={() => setShowDropdown(false)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-forest hover:underline"
                                >
                                  View <ExternalLink size={11} aria-hidden="true" />
                                </Link>
                              ) : (
                                <a
                                  href={notification.actionUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => setShowDropdown(false)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-forest hover:underline"
                                >
                                  View <ExternalLink size={11} aria-hidden="true" />
                                </a>
                              )
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {!loading && !loadError && notifications.length > 0 ? (
            <div className="border-t border-line px-4 py-2.5 text-[11px] text-faint">
              Showing the {notifications.length} most recent notification{notifications.length === 1 ? '' : 's'}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default NotificationCenter;
