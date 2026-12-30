import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'framer-motion';
import { ChevronDown, Compass, Menu, RefreshCw, X } from 'lucide-react';
import API from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { getStreamId } from '../context/userNormalization';
import { useActiveStream } from '../context/ActiveStreamContext';
import { Skeleton } from './ui';
import { cx, friendlyError } from '../lib/styles';
import { getRouteStreamSlug } from '../lib/streamContext';
import { motionTokens } from '../lib/motion';

const SidePanel = () => {
  const { user } = useAuth();
  const location = useLocation();
  const profileStreamId = getStreamId(user?.stream);
  const { activeStreamId: declaredStreamId } = useActiveStream();
  const routeStreamSlug = getRouteStreamSlug(location.pathname, location.search);
  const [streams, setStreams] = useState([]);
  const [expandedStreams, setExpandedStreams] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  const fetchStreams = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await API.get('/user/streams');
      setStreams(Array.isArray(data?.data) ? data.data : []);
    } catch (err) {
      setError(friendlyError(err, 'Unable to load learning paths.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?._id) void fetchStreams();
  }, [user?._id, fetchStreams]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  if (!user || user.role === 'admin') return null;

  const toggleStream = (streamId) => {
    setExpandedStreams((prev) => ({ ...prev, [streamId]: !prev[streamId] }));
  };

  const profileStream = streams.find((stream) => stream._id === profileStreamId);
  const routeStream = routeStreamSlug
    ? streams.find((stream) => stream.slug === routeStreamSlug)
    : null;
  const declaredStream = declaredStreamId
    ? streams.find((stream) => stream._id === declaredStreamId)
    : null;
  const viewingStream = routeStream || declaredStream || null;
  const activeStreamId = viewingStream?._id || profileStreamId;
  const browsingOtherBranch = Boolean(
    viewingStream && viewingStream._id !== profileStreamId
  );

  const content = (
    <>
      <div className="px-6 pb-5 pt-7 pr-16 lg:pr-6">
        <p className="text-eyebrow font-semibold uppercase text-tertiary">Your catalogue</p>
        <div className="mt-2 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-card-title font-semibold leading-tight text-ink">Learning paths</h2>
          <Link
            to="/dashboard"
            onClick={() => setDrawerOpen(false)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-muted transition-colors duration-micro ease-standard hover:border-forest/30 hover:text-forest lg:h-8 lg:w-8"
            aria-label="Open dashboard overview"
            title="Dashboard"
          >
            <Compass size={15} aria-hidden="true" />
          </Link>
        </div>
        {browsingOtherBranch ? (
          <div className="mt-3 space-y-1">
            <p className="break-words text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">
              Viewing <span className="font-medium text-forest">{viewingStream.name}</span>
            </p>
            {profileStream ? (
              <p className="break-words text-[11px] leading-relaxed text-tertiary [overflow-wrap:anywhere]">
                Your branch: {profileStream.name}
              </p>
            ) : null}
          </div>
        ) : profileStream ? (
          <p className="mt-3 break-words text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">
            Following <span className="font-medium text-forest">{profileStream.name}</span>
          </p>
        ) : viewingStream ? (
          <p className="mt-3 break-words text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">
            Viewing <span className="font-medium text-forest">{viewingStream.name}</span>
          </p>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6">
        {loading ? (
          <div className="space-y-3 px-1" aria-label="Loading learning paths">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="space-y-2 rounded-lg border border-line/70 p-3">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mx-1 rounded-lg border border-clay/25 bg-clay/[0.05] p-4">
            <p className="text-sm leading-relaxed text-clay">{error}</p>
            <button
              type="button"
              onClick={() => void fetchStreams()}
              className="mt-2 inline-flex min-h-10 items-center gap-2 text-xs font-medium text-forest hover:underline"
            >
              <RefreshCw size={13} aria-hidden="true" /> Try again
            </button>
          </div>
        ) : streams.length === 0 ? (
          <div className="mx-1 rounded-lg border border-dashed border-line p-4 text-sm leading-relaxed text-muted">
            No active branches are published yet. Check back once the catalogue is ready.
          </div>
        ) : (
          <nav aria-label="Streams and specializations" className="space-y-1">
            {streams.map((stream) => {
              const isExpanded = Object.hasOwn(expandedStreams, stream._id)
                ? expandedStreams[stream._id]
                : stream._id === activeStreamId;
              const isUserStream = activeStreamId === stream._id;
              const isProfileStream = profileStreamId === stream._id;

              return (
                <div key={stream._id}>
                  <button
                    type="button"
                    onClick={() => toggleStream(stream._id)}
                    aria-expanded={isExpanded}
                    className={cx(
                      'flex w-full items-start gap-3 rounded-control border-l-2 py-3 pl-3 pr-2 text-left transition-colors duration-micro ease-standard',
                      isUserStream
                        ? 'border-forest bg-forest/[0.06]'
                        : 'border-transparent hover:bg-ink/[0.04]'
                    )}
                  >
                    <span
                      className={cx(
                        'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                        isUserStream ? 'bg-ember' : 'bg-line'
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cx(
                          'block break-words text-meta font-medium leading-snug [overflow-wrap:anywhere]',
                          isUserStream ? 'text-ink' : 'text-ink/80'
                        )}
                      >
                        {stream.name}
                      </span>
                      <span className="mt-1 block text-xs text-muted">
                        {stream.subDomains?.length || 0}{' '}
                        {stream.subDomains?.length === 1 ? 'specialization' : 'specializations'}
                        {isProfileStream ? ' · Your branch' : ''}
                      </span>
                    </span>
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className={cx('mt-1 shrink-0 text-tertiary transition-transform duration-micro ease-standard', isExpanded && 'rotate-180')}
                    />
                  </button>

                  {isExpanded ? (
                    stream.subDomains?.length > 0 ? (
                      <ul className="mb-1 ml-4 mt-1 space-y-1 border-l border-line pl-3">
                        {stream.subDomains.map((subDomain) => {
                          const target = `/streams/${stream.slug}/substreams/${subDomain.slug}`;
                          const active = location.pathname === target;
                          return (
                            <li key={subDomain._id}>
                              <Link
                                to={target}
                                onClick={() => setDrawerOpen(false)}
                                className={cx(
                                  'block break-words rounded-control border-l-2 px-3 py-3 text-meta leading-snug transition-colors duration-micro ease-standard [overflow-wrap:anywhere] lg:py-2',
                                  active
                                    ? 'border-forest bg-panel font-medium text-forest shadow-soft'
                                    : 'border-transparent text-muted hover:bg-ink/[0.04] hover:text-ink'
                                )}
                              >
                                {subDomain.name}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mb-1 ml-4 border-l border-line px-3 py-2 text-xs text-tertiary">
                        No specializations published yet.
                      </p>
                    )
                  ) : null}
                </div>
              );
            })}
          </nav>
        )}
      </div>

      <div className="border-t border-line/70 px-6 py-5">
        <p className="text-xs leading-relaxed text-tertiary">
          Choose a path, open a role, and track courses as you complete them.
        </p>
      </div>
    </>
  );

  return (
    <>
      <aside className="no-print hidden h-full w-[17.5rem] shrink-0 flex-col border-r border-line/70 bg-canvas lg:flex">
        {content}
      </aside>

      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="no-print fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-forest px-4 py-3 text-sm font-medium text-cream shadow-lift transition-colors duration-micro ease-standard hover:bg-forest-600 lg:hidden"
        aria-label="Open learning paths"
        aria-expanded={drawerOpen}
      >
        <Menu size={17} aria-hidden="true" />
        Paths
      </button>

      <AnimatePresence>
        {drawerOpen ? (
          <div className="no-print fixed inset-0 z-drawer lg:hidden" role="dialog" aria-modal="true" aria-label="Learning paths">
            <Motion.button
              type="button"
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : motionTokens.duration.overlay }}
              className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close learning paths"
            />
            <Motion.aside
              initial={reduceMotion ? false : { x: '100%' }}
              animate={{ x: 0 }}
              exit={reduceMotion ? {} : { x: '100%' }}
              transition={reduceMotion ? { duration: 0 } : { duration: motionTokens.duration.overlay, ease: motionTokens.ease.editorial }}
              className="absolute inset-y-0 right-0 flex w-[min(21rem,90vw)] flex-col rounded-l-sheet border-l border-line bg-canvas shadow-overlay"
            >
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="absolute right-4 top-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-panel text-muted transition-colors duration-micro ease-standard hover:bg-raised hover:text-ink"
                aria-label="Close learning paths"
              >
                <X size={16} aria-hidden="true" />
              </button>
              {content}
            </Motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
};

export default SidePanel;
