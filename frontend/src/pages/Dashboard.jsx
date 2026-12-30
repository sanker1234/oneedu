import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Compass,
  FileText,
  GraduationCap,
  Layers,
  MessageSquare,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  ProgressBar,
  Skeleton,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { getStreamId } from '../context/userNormalization';
import { cx, formatDate, friendlyError } from '../lib/styles';
const levelPercent = { Beginner: 34, Intermediate: 67, Advanced: 100 };
const levelTone = { Beginner: 'info', Intermediate: 'warning', Advanced: 'success' };

const statusConfig = {
  applied: { label: 'Applied', tone: 'info' },
  interviewing: { label: 'Interviewing', tone: 'warning' },
  offered: { label: 'Offered', tone: 'success' },
  accepted: { label: 'Accepted', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
  withdrawn: { label: 'Withdrawn', tone: 'neutral' },
};

const courseTitle = (item) =>
  (typeof item.course === 'object' && item.course?.title) || 'Course';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const scrollToSection = (id) => {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
};

// Compact, action-oriented substitute for the full-page empty state.
const CompactEmpty = ({ icon: Icon, title, children, actions }) => (
  <div className="mt-4 rounded-lg border border-dashed border-line bg-raised/30 px-4 py-3.5">
    <div className="flex items-start gap-3">
      {Icon ? (
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-panel text-forest">
          <Icon size={13} aria-hidden="true" />
        </span>
      ) : null}
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">{children}</p>
        {actions ? (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-forest">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  </div>
);

const courseRoleId = (item) => {
  const course = item.course;
  if (!course || typeof course !== 'object') return null;
  const role = course.role;
  if (!role) return null;
  return typeof role === 'object' ? role._id : role;
};

const uniqueByName = (items) => {
  const seen = new Set();
  return items.filter((item) => {
    const key = typeof item === 'string' ? item : item?.name;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const DashboardSkeleton = () => (
  <div className="space-y-8" aria-label="Loading dashboard">
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-11 w-80 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-40 rounded-card" />
    </div>
    <div className="grid gap-4 border-y border-line py-6 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((item) => (
        <Skeleton key={item} className="h-16" />
      ))}
    </div>
    <div className="grid gap-6 lg:grid-cols-3">
      <Skeleton className="h-64 rounded-card lg:col-span-2" />
      <Skeleton className="h-64 rounded-card" />
    </div>
    <Skeleton className="h-44 rounded-card" />
  </div>
);

const Dashboard = () => {
  const { user, updateUser } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedStreamId = getStreamId(user?.stream);

  const [streams, setStreams] = useState([]);
  const [careerPath, setCareerPath] = useState(null);
  const [applications, setApplications] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [partialErrors, setPartialErrors] = useState({});
  const [choosingStream, setChoosingStream] = useState(false);
  const [savingStream, setSavingStream] = useState(null);
  const [streamError, setStreamError] = useState('');
  const [welcome, setWelcome] = useState(Boolean(location.state?.welcome));
  const [openStage, setOpenStage] = useState(null);
  const [courseCatalogue, setCourseCatalogue] = useState({
    status: 'idle',
    streamId: null,
    items: [],
    error: '',
  });

  useEffect(() => {
    if (location.state?.welcome) {
      navigate(location.pathname, { replace: true, state: null });
    }
    // Only clear the one-time route state on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (user?.role === 'admin') navigate('/admin', { replace: true });
  }, [user, navigate]);

  const loadData = useCallback(async () => {
    if (!user?._id) return;
    setLoading(true);
    setError('');
    setPartialErrors({});

    const requests = [
      API.get('/user/streams'),
      API.get('/user/jobs/applications'),
      API.get('/user/analytics'),
      API.get('/auth/me'),
      selectedStreamId ? API.get(`/user/career-path/${selectedStreamId}`) : Promise.resolve(null),
    ];
    const [streamsResult, applicationsResult, analyticsResult, meResult, careerResult] =
      await Promise.allSettled(requests);
    const nextPartial = {};

    // Login returns courseProgress with raw course ids. Refresh the profile so
    // course titles, providers and role links render on the first visit.
    if (meResult.status === 'fulfilled' && meResult.value?.data?.data) {
      updateUser(meResult.value.data.data);
    }

    if (streamsResult.status === 'fulfilled') {
      setStreams(streamsResult.value?.data?.data || []);
    } else {
      setStreams([]);
      setError(friendlyError(streamsResult.reason, 'Unable to load the branch catalogue.'));
    }

    if (applicationsResult.status === 'fulfilled') {
      setApplications(applicationsResult.value?.data?.data || []);
    } else {
      setApplications([]);
      nextPartial.applications = friendlyError(applicationsResult.reason, 'Applications could not be loaded.');
    }

    if (analyticsResult.status === 'fulfilled') {
      setAnalytics(analyticsResult.value?.data?.data || null);
    } else {
      setAnalytics(null);
      nextPartial.analytics = friendlyError(analyticsResult.reason, 'Analytics could not be loaded.');
    }

    if (selectedStreamId) {
      if (careerResult.status === 'fulfilled' && careerResult.value) {
        setCareerPath(careerResult.value?.data?.data || null);
      } else {
        setCareerPath(null);
        if (careerResult.status === 'rejected') {
          nextPartial.career = friendlyError(careerResult.reason, 'Your branch details could not be loaded.');
        }
      }
    } else {
      setCareerPath(null);
    }

    setPartialErrors(nextPartial);
    setLoading(false);
  }, [selectedStreamId, updateUser, user?._id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleStreamSelect = async (streamId) => {
    setSavingStream(streamId);
    setStreamError('');
    try {
      const { data } = await API.put('/user/profile', { stream: streamId });
      // Keep the populated courseProgress already in context; only the branch changed.
      updateUser({ ...(user || {}), stream: getStreamId(data?.data?.stream) });
      setChoosingStream(false);
    } catch (err) {
      setStreamError(friendlyError(err, 'Could not update your branch. Please try again.'));
    } finally {
      setSavingStream(null);
    }
  };

  const activeStream = useMemo(() => {
    const found = streams.find((stream) => stream._id === selectedStreamId);
    if (found) return found;
    return careerPath ? { ...careerPath, subDomains: careerPath.subDomains || [] } : null;
  }, [streams, selectedStreamId, careerPath]);

  const subDomains = useMemo(() => activeStream?.subDomains || [], [activeStream]);
  const hasStream = Boolean(selectedStreamId);
  const overview = analytics?.overview || null;

  // Load real catalogue courses once per branch, so counts and the course
  // stage are ready without inventing any course data.
  const loadedCourseStreamRef = useRef(null);
  const courseRequestRef = useRef(0);

  const loadCourseCatalogue = useCallback(
    async ({ force = false } = {}) => {
      if (!activeStream?._id || !activeStream?.slug || subDomains.length === 0) return;
      if (!force && loadedCourseStreamRef.current === activeStream._id) return;
      loadedCourseStreamRef.current = activeStream._id;
      const requestId = courseRequestRef.current + 1;
      courseRequestRef.current = requestId;
      setCourseCatalogue({ status: 'loading', streamId: activeStream._id, items: [], error: '' });

      const results = await Promise.allSettled(
        subDomains.map((subDomain) =>
          API.get(`/user/streams/${activeStream.slug}/substreams/${subDomain.slug}/courses`)
        )
      );
      if (courseRequestRef.current !== requestId) return;
      const byId = new Map();
      results.forEach((result, index) => {
        if (result.status !== 'fulfilled') return;
        const subDomain = subDomains[index];
        const list = result.value?.data?.data?.courses || [];
        for (const course of list) {
          if (!course?._id || byId.has(String(course._id))) continue;
          byId.set(String(course._id), {
            ...course,
            subDomainName: subDomain.name,
            subDomainId: subDomain._id,
          });
        }
      });
      const items = [...byId.values()].sort((a, b) => (a.title || '').localeCompare(b.title || ''));
      const rejected = results.filter((result) => result.status === 'rejected').length;
      const failed = items.length === 0 && rejected > 0;
      setCourseCatalogue({
        status: failed ? 'error' : 'ready',
        streamId: activeStream._id,
        items,
        error: failed ? 'Available courses could not be loaded right now.' : '',
      });
    },
    [activeStream?._id, activeStream?.slug, subDomains]
  );

  useEffect(() => {
    void loadCourseCatalogue();
  }, [loadCourseCatalogue]);

  const catalogueCourses = courseCatalogue.items;
  const catalogueCourseCount = courseCatalogue.status === 'ready' ? catalogueCourses.length : null;
  const courseCountsBySubDomain = useMemo(() => {
    const counts = new Map();
    for (const course of catalogueCourses) {
      const key = String(course.subDomainId || '');
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [catalogueCourses]);

  const skillProgress = useMemo(() => user?.skillProgress || [], [user?.skillProgress]);
  const courseProgress = useMemo(() => user?.courseProgress || [], [user?.courseProgress]);
  const completedCourses =
    overview?.completedCourses ?? courseProgress.filter((item) => item.isCompleted).length;
  const totalCourses = overview?.totalCourses ?? courseProgress.length;
  const coursesInProgress = courseProgress.filter((item) => !item.isCompleted).length;
  const averageCourseCompletion = courseProgress.length
    ? Math.round(
        courseProgress.reduce((sum, item) => sum + (Number(item.completionPercentage) || 0), 0) /
          courseProgress.length
      )
    : 0;

  const statusCounts = useMemo(() => {
    const counts = { applied: 0, interviewing: 0, offered: 0, rejected: 0, withdrawn: 0 };
    if (overview) {
      counts.applied = overview.appliedApplications ?? overview.pendingApplications ?? 0;
      counts.interviewing = overview.interviewingApplications ?? 0;
      counts.offered = overview.offeredApplications ?? overview.acceptedApplications ?? 0;
      counts.rejected = overview.rejectedApplications ?? 0;
      counts.withdrawn = overview.withdrawnApplications ?? 0;
      return counts;
    }
    for (const application of applications) {
      const status = application.status;
      if (Object.hasOwn(counts, status)) counts[status] += 1;
    }
    return counts;
  }, [overview, applications]);

  const totalApplications = overview?.totalApplications ?? applications.length;
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const showStreamPicker = !hasStream || choosingStream;

  const targetFor = useCallback(
    (subDomain) =>
      activeStream?.slug && subDomain?.slug
        ? `/streams/${activeStream.slug}/substreams/${subDomain.slug}`
        : null,
    [activeStream?.slug]
  );

  const roadmapSkills = useMemo(() => {
    const fromCatalogue = subDomains.flatMap((subDomain) => subDomain.skills || []);
    const fromProfile = skillProgress.map((item) => item.skill);
    return uniqueByName([...fromCatalogue, ...fromProfile]).filter(Boolean);
  }, [subDomains, skillProgress]);

  const certifications = useMemo(
    () =>
      uniqueByName(subDomains.flatMap((subDomain) => subDomain.recommendedCertifications || [])).slice(0, 4),
    [subDomains]
  );

  const inProgressCourse = useMemo(() => {
    const withProgress = courseProgress.find(
      (item) => !item.isCompleted && Number(item.completionPercentage) > 0
    );
    return withProgress || courseProgress.find((item) => !item.isCompleted) || null;
  }, [courseProgress]);

  const firstTarget = subDomains[0] ? targetFor(subDomains[0]) : null;

  const nextSteps = useMemo(() => {
    const steps = [];
    const firstSubDomain = subDomains[0];
    const firstTarget = firstSubDomain ? targetFor(firstSubDomain) : null;

    if (inProgressCourse) {
      const title = courseTitle(inProgressCourse);
      const percentage = Math.round(Number(inProgressCourse.completionPercentage) || 0);
      const roleId = courseRoleId(inProgressCourse);
      steps.push({
        id: 'continue-course',
        icon: BookOpen,
        title: `Continue ${title}`,
        description: `You are ${percentage}% through this course. Picking it back up keeps your plan moving.`,
        cta: 'Resume course',
        to: roleId ? `/role/${roleId}` : '/profile?tab=progress',
      });
    } else if (firstSubDomain) {
      steps.push({
        id: 'start-course',
        icon: BookOpen,
        title: `Start learning for ${firstSubDomain.name}`,
        description: 'Browse the courses attached to this specialization and begin the one that fits your target role.',
        cta: 'Find a course',
        to: firstTarget || '/search',
      });
    }

    if (skillProgress.length < 3) {
      steps.push({
        id: 'skills',
        icon: Target,
        title: 'Record your current skill levels',
        description:
          skillProgress.length === 0
            ? 'Mark where you stand on the skills your target roles expect, so your gaps are visible.'
            : `You have ${skillProgress.length} skill${skillProgress.length === 1 ? '' : 's'} tracked. Add a few more to see the full picture.`,
        cta: 'Update skills',
        to: '/profile?tab=profile',
      });
    }

    if (certifications.length > 0) {
      const firstCertification = certifications[0];
      steps.push({
        id: 'certification',
        icon: Award,
        title: `Explore the ${firstCertification.name} certification`,
        description: firstCertification.issuer
          ? `Offered by ${firstCertification.issuer}${firstCertification.level ? ` · ${firstCertification.level}` : ''}.`
          : 'A certification recommended for the roles in your branch.',
        cta: 'See certification',
        to: firstTarget || '/search',
      });
    }

    if (totalApplications === 0) {
      steps.push({
        id: 'jobs',
        icon: Briefcase,
        title: `Find roles that fit ${activeStream?.name || 'your branch'}`,
        description: 'Search openings tied to your catalogue, check your match, and submit a first application.',
        cta: 'Search opportunities',
        to: '/search',
      });
    }

    const resume = user?.resume || {};
    const hasResumeDetails = Boolean(resume.summary || resume.personalInfo?.phone || resume.experience?.length);
    if (!hasResumeDetails) {
      steps.push({
        id: 'resume',
        icon: FileText,
        title: 'Strengthen your resume',
        description: 'Add contact details and a short summary so every application carries a complete profile.',
        cta: 'Open resume',
        to: '/resume',
      });
    }

    if (steps.length === 0) {
      steps.push({
        id: 'keep-going',
        icon: Sparkles,
        title: 'Keep your plan current',
        description: 'Your basics are in place. Review new roles and courses as the catalogue grows.',
        cta: 'Explore catalogue',
        to: '/search',
      });
    }

    return steps.slice(0, 4);
  }, [activeStream?.name, certifications, inProgressCourse, skillProgress.length, subDomains, targetFor, totalApplications, user?.resume]);

  const activity = useMemo(() => {
    const applicationItems = applications.map((application) => {
      const config = statusConfig[application.status] || statusConfig.applied;
      return {
        id: `application-${application._id}`,
        kind: 'application',
        title: application.job?.title || 'Job no longer available',
        meta: `${application.job?.company || 'Company unavailable'} · ${config.label}`,
        date: application.appliedDate || application.createdAt,
        to: '/applications',
      };
    });

    const courseItems = courseProgress.map((item, index) => {
      const roleId = courseRoleId(item);
      return {
        id: `course-${item._id || index}`,
        kind: 'course',
        title: courseTitle(item),
        meta: item.isCompleted
          ? 'Course completed'
          : `${Math.round(Number(item.completionPercentage) || 0)}% complete`,
        date: item.completedAt || item.startedAt || null,
        to: roleId ? `/role/${roleId}` : '/profile?tab=progress',
      };
    });

    return [...applicationItems, ...courseItems]
      .filter((item) => item.date && !Number.isNaN(new Date(item.date).getTime()))
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 5);
  }, [applications, courseProgress]);

  const recentApplications = applications.slice(0, 3);

  const shortcuts = [
    { label: 'Search jobs & courses', description: 'Find roles that match your skills', to: '/search', icon: Search },
    { label: 'Track applications', description: 'Review status and withdraw if plans change', to: '/applications', icon: Briefcase },
    { label: 'Build your resume', description: 'Edit sections, save and export', to: '/resume', icon: FileText },
    { label: 'Share feedback', description: 'Tell us what to improve', to: '/feedback', icon: MessageSquare },
  ];

  const scrollToSpecializations = () => scrollToSection('specializations');

  const revealStage = (stageId) => {
    setOpenStage(stageId);
    window.requestAnimationFrame(() => scrollToSection('roadmap'));
  };

  const revealCourses = () => revealStage('courses');

  if (loading && !streams.length && !analytics && !user?.stream) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <DashboardSkeleton />
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl space-y-9 px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-9">
        {welcome ? (
          <Alert tone="success" onDismiss={() => setWelcome(false)}>
            Your account is ready. Choose your branch below to unlock specializations, role roadmaps and courses.
          </Alert>
        ) : null}

        {error ? (
          <ErrorState title="Dashboard unavailable" message={error} onRetry={() => void loadData()} />
        ) : null}

        {!error && (partialErrors.applications || partialErrors.analytics || partialErrors.career) ? (
          <Alert tone="warning">
            Some sections could not be refreshed:{' '}
            {[partialErrors.career, partialErrors.applications, partialErrors.analytics].filter(Boolean).join(' ')}{' '}
            <button
              type="button"
              onClick={() => void loadData()}
              className="font-medium underline underline-offset-4 hover:text-ink"
            >
              Retry
            </button>
          </Alert>
        ) : null}

        {showStreamPicker ? (
          <section className="space-y-8" aria-labelledby="choose-branch-heading">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Get oriented</p>
                <h1
                  id="choose-branch-heading"
                  className="mt-3 font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.6rem]"
                >
                  {hasStream ? 'Choose a different branch' : 'Where are you starting from?'}
                </h1>
                <p className="mt-3 text-pretty text-sm leading-relaxed text-muted sm:text-base">
                  Select the branch closest to your degree. It sets the specializations, role roadmaps and courses
                  that appear across your workspace.
                </p>
              </div>
              {hasStream ? (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={X}
                  onClick={() => {
                    setChoosingStream(false);
                    setStreamError('');
                  }}
                >
                  Keep current branch
                </Button>
              ) : null}
            </div>

            {streamError ? (
              <Alert tone="error" onDismiss={() => setStreamError('')}>
                {streamError}
              </Alert>
            ) : null}

            {loading && streams.length === 0 ? (
              <div className="space-y-4 border-t border-line pt-6">
                {[0, 1, 2].map((item) => (
                  <Skeleton key={item} className="h-20" />
                ))}
              </div>
            ) : streams.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="No branches published yet"
                description="Once an administrator publishes branches in the catalogue, they will appear here for selection."
                action={
                  <Button variant="secondary" icon={RefreshCw} onClick={() => void loadData()}>
                    Refresh
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {streams.map((stream, index) => {
                  const isCurrent = stream._id === selectedStreamId;
                  const count = stream.subDomains?.length || 0;
                  return (
                    <li key={stream._id} className="py-6">
                      <div className="grid gap-4 sm:grid-cols-[2.5rem_1fr_auto] sm:items-start">
                        <span className="font-display text-lg text-faint tabular">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h2 className="font-display text-xl font-semibold leading-snug text-ink">
                              {stream.name}
                            </h2>
                            {isCurrent ? <Badge tone="accent">Current branch</Badge> : null}
                          </div>
                          <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-muted">
                            {stream.description || 'Explore the specializations and roles in this branch.'}
                          </p>
                          <p className="mt-2 text-xs text-faint">
                            {count} {count === 1 ? 'specialization' : 'specializations'}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant={isCurrent ? 'secondary' : 'primary'}
                          loading={savingStream === stream._id}
                          disabled={Boolean(savingStream)}
                          onClick={() => void handleStreamSelect(stream._id)}
                          className="self-start"
                        >
                          {isCurrent ? 'Keep this branch' : 'Select branch'}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <>
            {/* A. Welcome and career direction */}
            <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:items-stretch lg:gap-8">
              <div className="flex flex-col justify-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">
                  Your workspace
                </p>
                <h1 className="mt-2.5 text-balance font-display text-[2rem] font-semibold leading-[1.03] tracking-tight text-ink sm:text-[2.5rem] lg:text-[2.75rem]">
                  Welcome back, {firstName}.
                </h1>
                <p className="mt-3 max-w-lg text-pretty text-sm leading-relaxed text-muted sm:text-[0.95rem]">
                  {subDomains.length > 0
                    ? `You are following ${activeStream?.name}. There are ${subDomains.length} specializations, ${coursesInProgress} course${coursesInProgress === 1 ? '' : 's'} in progress and ${totalApplications} application${totalApplications === 1 ? '' : 's'} on record.`
                    : 'Your branch is ready. Open a specialization to see the roles, skills and courses attached to it.'}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <Button as={Link} to="/search" icon={Search}>
                    Explore catalogue
                  </Button>
                  <Button variant="secondary" icon={Compass} onClick={() => setChoosingStream(true)}>
                    Change branch
                  </Button>
                </div>
              </div>

              <div className="relative flex flex-col justify-between overflow-hidden rounded-card bg-forest p-5 text-cream shadow-lift sm:p-6">
                <div
                  className="pointer-events-none absolute inset-0 opacity-[0.14]"
                  aria-hidden="true"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, rgba(248,245,237,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(248,245,237,0.6) 1px, transparent 1px)',
                    backgroundSize: '48px 48px',
                    maskImage: 'radial-gradient(ellipse 80% 80% at 80% 0%, black 10%, transparent 100%)',
                  }}
                />
                <div className="relative">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cream/60">
                    Career direction
                  </p>
                  <p className="mt-2 font-display text-[1.4rem] font-semibold leading-tight text-cream sm:text-[1.55rem]">
                    {activeStream?.name || 'Loading your branch…'}
                  </p>
                  <p className="mt-1 text-xs text-cream/65">
                    {subDomains.length} {subDomains.length === 1 ? 'specialization' : 'specializations'} in this branch
                  </p>
                </div>

                {subDomains.length > 0 ? (
                  <ul className="relative mt-4 space-y-2 border-t border-cream/15 pt-4">
                    {subDomains.slice(0, 3).map((subDomain) => (
                      <li key={subDomain._id} className="flex items-start gap-2.5 text-[13px] leading-snug text-cream/85">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ember" aria-hidden="true" />
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{subDomain.name}</span>
                      </li>
                    ))}
                    {subDomains.length > 3 ? (
                      <li className="pl-4 text-xs text-cream/55">+{subDomains.length - 3} more</li>
                    ) : null}
                  </ul>
                ) : null}

                <button
                  type="button"
                  onClick={scrollToSpecializations}
                  className="relative mt-4 inline-flex w-fit items-center gap-2 text-[13px] font-medium text-cream underline-offset-4 hover:underline"
                >
                  View specializations
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </section>

            {/* B. Real progress overview */}
            <section aria-label="Progress overview" className="border-y border-line">
              <dl className="grid grid-cols-2 divide-line sm:divide-x lg:grid-cols-4">
                {[
                  {
                    label: 'Skills tracked',
                    value: skillProgress.length,
                    hint:
                      skillProgress.length > 0
                        ? `${skillProgress.filter((item) => item.level === 'Advanced').length} advanced · ${skillProgress.filter((item) => item.level === 'Intermediate').length} intermediate`
                        : 'Record levels from your profile',
                  },
                  {
                    label: 'Courses completed',
                    value: `${completedCourses} / ${totalCourses}`,
                    hint: totalCourses ? `${averageCourseCompletion}% average completion` : 'No courses started yet',
                  },
                  {
                    label: 'Courses in progress',
                    value: coursesInProgress,
                    hint: inProgressCourse ? courseTitle(inProgressCourse) : 'Start one from a specialization',
                  },
                  {
                    label: 'Applications',
                    value: totalApplications,
                    hint: `${statusCounts.interviewing} interviewing · ${statusCounts.offered} offered`,
                  },
                ].map((stat) => (
                  <div key={stat.label} className="px-1 py-5 sm:px-6 sm:first:pl-0 sm:last:pr-0">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{stat.label}</dt>
                    <dd className="mt-2">
                      <span className="block truncate font-display text-[2rem] font-semibold leading-none tracking-tight text-ink tabular">
                        {stat.value}
                      </span>
                      <span className="mt-1.5 block truncate text-xs leading-relaxed text-faint">{stat.hint}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* C. Next-step planner + application tracker */}
            <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
              <Card className="overflow-hidden" as="section" aria-labelledby="next-steps-heading">
                <div className="border-b border-line/80 px-5 py-4 sm:px-6">
                  <h2 id="next-steps-heading" className="font-display text-xl font-semibold tracking-tight text-ink">
                    Your next steps
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    Derived from your branch, courses and applications — no scores invented.
                  </p>
                </div>
                <ol className="divide-y divide-line/70">
                  {nextSteps.map((step, index) => (
                    <li key={step.id}>
                      <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-start sm:gap-4 sm:px-6">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-forest/15 bg-forest/[0.06] font-display text-sm font-semibold text-forest">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[0.95rem] font-medium leading-snug text-ink">{step.title}</h3>
                          <p className="mt-1 text-pretty text-[13px] leading-relaxed text-muted">{step.description}</p>
                        </div>
                        {step.id === 'start-course' ? (
                          <button
                            type="button"
                            onClick={revealCourses}
                            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md px-1.5 py-1 text-[13px] font-medium text-forest underline-offset-4 hover:underline"
                          >
                            {step.cta}
                            <ArrowRight size={13} aria-hidden="true" />
                          </button>
                        ) : (
                          <Link
                            to={step.to}
                            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md px-1.5 py-1 text-[13px] font-medium text-forest underline-offset-4 hover:underline"
                          >
                            {step.cta}
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>

              <Card className="flex flex-col p-5 sm:p-6" as="section" aria-labelledby="tracker-heading">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="tracker-heading" className="font-display text-xl font-semibold tracking-tight text-ink">
                      Application tracker
                    </h2>
                    <p className="mt-1 text-sm text-muted">Where each application stands.</p>
                  </div>
                  <Badge tone="neutral">{totalApplications} total</Badge>
                </div>

                <ul className="mt-5 space-y-3.5">
                  {Object.entries(statusConfig)
                    .filter(([key]) => key !== 'accepted')
                    .map(([key, config]) => {
                      const count = statusCounts[key] || 0;
                      const percentage = totalApplications > 0 ? (count / totalApplications) * 100 : 0;
                      return (
                        <li key={key}>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[13px] font-medium text-ink/80">{config.label}</span>
                            <span className="tabular text-[13px] font-medium text-ink">{count}</span>
                          </div>
                          <ProgressBar
                            value={percentage}
                            tone={key === 'offered' ? 'success' : key === 'interviewing' ? 'warning' : key === 'rejected' ? 'coral' : 'info'}
                            className="mt-1.5"
                            label={`${config.label} applications`}
                          />
                        </li>
                      );
                    })}
                </ul>

                <div className="mt-auto pt-5">
                  {recentApplications.length > 0 ? (
                    <div className="space-y-2 border-t border-line/70 pt-4">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">Recent</p>
                      {recentApplications.map((application) => (
                        <Link
                          key={application._id}
                          to="/applications"
                          className="flex items-start justify-between gap-3 rounded-md px-2 py-1.5 transition-colors hover:bg-ink/[0.04]"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium text-ink">
                              {application.job?.title || 'Job no longer available'}
                            </span>
                            <span className="mt-0.5 block truncate text-[11px] text-faint">
                              {application.job?.company || 'Company unavailable'}
                            </span>
                          </span>
                          <span className="shrink-0 text-[11px] text-muted">
                            {(statusConfig[application.status] || statusConfig.applied).label}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="border-t border-line/70 pt-4 text-xs leading-relaxed text-faint">
                      No applications yet. Search roles to submit your first application.
                    </p>
                  )}
                  <Button as={Link} to="/applications" variant="secondary" size="sm" className="mt-4 w-full">
                    Open applications
                  </Button>
                </div>
              </Card>
            </div>

            {/* D. Career roadmap */}
            <section id="roadmap" aria-labelledby="roadmap-heading" className="scroll-mt-24">
              <div className="max-w-2xl">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Career roadmap</p>
                <h2
                  id="roadmap-heading"
                  className="mt-2.5 font-display text-[1.7rem] font-semibold leading-tight tracking-tight text-ink sm:text-[2rem]"
                >
                  From direction to opportunity.
                </h2>
                <p className="mt-2 text-pretty text-sm leading-relaxed text-muted">
                  Open any stage to explore the skills, courses, certifications and openings attached to{' '}
                  {activeStream?.name || 'your branch'}. Only your recorded progress is shown.
                </p>
              </div>

              <ol className="mt-6 border-t border-line">
                {[
                  {
                    id: 'direction',
                    label: 'Direction',
                    title: activeStream?.name || 'Not selected',
                    detail: `${subDomains.length} specializations in this branch`,
                  },
                  {
                    id: 'skills',
                    label: 'Skills',
                    title: roadmapSkills.length ? `${roadmapSkills.length} skills mapped` : 'No skills mapped yet',
                    detail:
                      skillProgress.length > 0
                        ? `${skillProgress.length} skill level${skillProgress.length === 1 ? '' : 's'} recorded`
                        : 'No skill levels recorded yet',
                  },
                  {
                    id: 'courses',
                    label: 'Courses',
                    title:
                      totalCourses > 0
                        ? `${completedCourses} of ${totalCourses} completed`
                        : catalogueCourseCount
                          ? `${catalogueCourseCount} courses available`
                          : 'No courses started',
                    detail:
                      totalCourses > 0
                        ? `${averageCourseCompletion}% average completion`
                        : catalogueCourseCount === 0
                          ? 'No courses published for this branch yet'
                          : 'Open to browse the real catalogue',
                  },
                  {
                    id: 'credentials',
                    label: 'Projects & certifications',
                    title: certifications.length
                      ? `${certifications.length} certifications suggested`
                      : 'No certifications listed',
                    detail:
                      certifications
                        .slice(0, 2)
                        .map((item) => item.name)
                        .join(' · ') || 'Add projects and certifications to your resume',
                  },
                  {
                    id: 'opportunities',
                    label: 'Opportunities',
                    title: totalApplications ? `${totalApplications} applications tracked` : 'No applications yet',
                    detail: totalApplications
                      ? `${statusCounts.interviewing} interviewing · ${statusCounts.offered} offered`
                      : 'Search roles tied to your catalogue',
                  },
                ].map((stage, index) => {
                  const isOpen = openStage === stage.id;
                  const panelId = `roadmap-panel-${stage.id}`;
                  return (
                    <li key={stage.id} className="border-b border-line">
                      <h3>
                        <button
                          type="button"
                          onClick={() => setOpenStage(isOpen ? null : stage.id)}
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          className="group flex w-full items-start gap-4 py-3.5 text-left transition-colors hover:bg-ink/[0.02] focus-visible:bg-ink/[0.03] sm:px-1"
                        >
                          <span className="mt-0.5 font-display text-sm text-faint tabular">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">
                              {stage.label}
                            </span>
                            <span className="mt-1 block font-display text-[1.08rem] font-semibold leading-snug text-ink">
                              {stage.title}
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-muted">{stage.detail}</span>
                          </span>
                          <ChevronDown
                            size={15}
                            aria-hidden="true"
                            className={cx(
                              'mt-1 shrink-0 text-faint transition-transform duration-200 group-hover:text-forest',
                              isOpen && 'rotate-180 text-forest'
                            )}
                          />
                        </button>
                      </h3>

                      {isOpen ? (
                        <div
                          id={panelId}
                          role="region"
                          aria-label={`${stage.label} details`}
                          className="animate-fade-up pb-4 motion-reduce:animate-none sm:pl-10"
                        >
                          {stage.id === 'direction' ? (
                            subDomains.length === 0 ? (
                              <p className="border-t border-line/70 pt-3 text-xs leading-relaxed text-muted">
                                No specializations are published for this branch yet.
                              </p>
                            ) : (
                              <ul className="divide-y divide-line/70 border-t border-line/70">
                                {subDomains.map((subDomain) => {
                                  const target = targetFor(subDomain);
                                  const count = courseCountsBySubDomain.get(String(subDomain._id));
                                  return (
                                    <li key={subDomain._id}>
                                      {target ? (
                                        <Link
                                          to={target}
                                          className="flex items-center justify-between gap-3 py-2.5 text-[13px] transition-colors hover:text-forest"
                                        >
                                          <span className="min-w-0 break-words [overflow-wrap:anywhere] text-ink">
                                            {subDomain.name}
                                          </span>
                                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-faint">
                                            {typeof count === 'number'
                                              ? `${count} course${count === 1 ? '' : 's'}`
                                              : 'Open'}
                                            <ArrowUpRight size={11} aria-hidden="true" />
                                          </span>
                                        </Link>
                                      ) : (
                                        <span className="block py-2.5 text-[13px] text-muted">{subDomain.name}</span>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )
                          ) : null}

                          {stage.id === 'skills' ? (
                            <div className="border-t border-line/70 pt-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs leading-relaxed text-muted">
                                  {skillProgress.length > 0
                                    ? `${skillProgress.length} level${skillProgress.length === 1 ? '' : 's'} recorded · ${roadmapSkills.length} mapped from your specializations`
                                    : `No levels recorded yet · ${roadmapSkills.length} skills mapped from your specializations`}
                                </p>
                                <Link
                                  to="/profile?tab=profile"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                                >
                                  Update skills
                                  <ArrowRight size={11} aria-hidden="true" />
                                </Link>
                              </div>
                              {roadmapSkills.length > 0 ? (
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                  {roadmapSkills.slice(0, 10).map((skill) => (
                                    <Badge key={skill} tone="neutral">
                                      {skill}
                                    </Badge>
                                  ))}
                                  {roadmapSkills.length > 10 ? (
                                    <Badge tone="neutral">+{roadmapSkills.length - 10} more</Badge>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          ) : null}

                          {stage.id === 'courses' ? (
                            <div className="border-t border-line/70 pt-3">
                              {courseCatalogue.status === 'loading' ? (
                                <div className="space-y-2" aria-label="Loading catalogue courses">
                                  <Skeleton className="h-9" />
                                  <Skeleton className="h-9" />
                                </div>
                              ) : courseCatalogue.status === 'error' ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs leading-relaxed text-clay">{courseCatalogue.error}</p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      loadedCourseStreamRef.current = null;
                                      void loadCourseCatalogue({ force: true });
                                    }}
                                    className="text-xs font-medium text-forest hover:underline"
                                  >
                                    Try again
                                  </button>
                                </div>
                              ) : catalogueCourses.length === 0 ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs leading-relaxed text-muted">
                                    No courses are published for these specializations yet.
                                  </p>
                                  <Link
                                    to="/search"
                                    className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                                  >
                                    Explore catalogue
                                    <ArrowRight size={11} aria-hidden="true" />
                                  </Link>
                                </div>
                              ) : (
                                <>
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs leading-relaxed text-muted">
                                      <span className="font-medium text-ink">{catalogueCourses.length}</span> available
                                      across {subDomains.length} specializations · {courseProgress.length} started
                                    </p>
                                    {courseProgress.length > 0 ? (
                                      <Link
                                        to="/profile?tab=progress"
                                        className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                                      >
                                        View progress
                                        <ArrowRight size={11} aria-hidden="true" />
                                      </Link>
                                    ) : null}
                                  </div>
                                  <ul className="mt-2 divide-y divide-line/70">
                                    {catalogueCourses.slice(0, 6).map((course) => {
                                      const subDomain = subDomains.find(
                                        (item) => String(item._id) === String(course.subDomainId)
                                      );
                                      const target = subDomain ? targetFor(subDomain) : '/search';
                                      return (
                                        <li key={course._id}>
                                          <Link
                                            to={target}
                                            className="flex items-start justify-between gap-3 py-2.5 transition-colors hover:text-forest"
                                          >
                                            <span className="min-w-0">
                                              <span className="block break-words text-[13px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">
                                                {course.title}
                                              </span>
                                              <span className="mt-0.5 block text-[11px] text-faint">
                                                {[course.provider, course.type, course.duration]
                                                  .filter(Boolean)
                                                  .join(' · ')}
                                              </span>
                                            </span>
                                            <ArrowUpRight
                                              size={12}
                                              className="mt-1 shrink-0 text-faint"
                                              aria-hidden="true"
                                            />
                                          </Link>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                  {catalogueCourses.length > 6 ? (
                                    <p className="mt-2 text-[11px] leading-relaxed text-faint">
                                      +{catalogueCourses.length - 6} more in the catalogue. Open a specialization for
                                      the full list.
                                    </p>
                                  ) : null}
                                </>
                              )}
                            </div>
                          ) : null}

                          {stage.id === 'credentials' ? (
                            <div className="border-t border-line/70 pt-3">
                              {certifications.length === 0 ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs leading-relaxed text-muted">
                                    No certifications are listed for this branch yet.
                                  </p>
                                  <Link
                                    to="/resume"
                                    className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                                  >
                                    Add projects
                                    <ArrowRight size={11} aria-hidden="true" />
                                  </Link>
                                </div>
                              ) : (
                                <>
                                  <ul className="divide-y divide-line/70">
                                    {certifications.map((certification) => (
                                      <li
                                        key={certification.name}
                                        className="flex items-start justify-between gap-3 py-2.5"
                                      >
                                        <span className="min-w-0">
                                          <span className="block text-[13px] font-medium text-ink">
                                            {certification.name}
                                          </span>
                                          <span className="mt-0.5 block text-[11px] text-faint">
                                            {[certification.issuer, certification.level]
                                              .filter(Boolean)
                                              .join(' · ') || 'Recommended certification'}
                                          </span>
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-medium text-forest">
                                    <Link to="/resume" className="hover:underline">
                                      Add to resume
                                    </Link>
                                    {firstTarget ? (
                                      <Link to={firstTarget} className="hover:underline">
                                        See in a specialization
                                      </Link>
                                    ) : null}
                                  </div>
                                </>
                              )}
                            </div>
                          ) : null}

                          {stage.id === 'opportunities' ? (
                            <div className="border-t border-line/70 pt-3">
                              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
                                {[
                                  ['Applied', 'applied'],
                                  ['Interviewing', 'interviewing'],
                                  ['Offered', 'offered'],
                                  ['Rejected', 'rejected'],
                                  ['Withdrawn', 'withdrawn'],
                                ].map(([label, key]) => (
                                  <div key={key}>
                                    <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                                      {label}
                                    </dt>
                                    <dd className="mt-0.5 tabular text-sm font-medium text-ink">
                                      {statusCounts[key] || 0}
                                    </dd>
                                  </div>
                                ))}
                              </dl>
                              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs font-medium text-forest">
                                <Link to="/search" className="hover:underline">
                                  Search opportunities
                                </Link>
                                <Link to="/applications" className="hover:underline">
                                  Open applications
                                </Link>
                              </div>
                              <p className="mt-2 text-[11px] leading-relaxed text-faint">
                                {totalApplications === 0
                                  ? 'No applications sent yet. Search roles to submit your first.'
                                  : 'Counts update from your saved applications.'}
                              </p>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Specializations */}
            <section id="specializations" aria-labelledby="specializations-heading" className="scroll-mt-24">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="max-w-2xl">
                  <h2
                    id="specializations-heading"
                    className="font-display text-[1.8rem] font-semibold leading-tight tracking-tight text-ink sm:text-[2.2rem]"
                  >
                    Specializations in {activeStream?.name || 'your branch'}
                  </h2>
                  <p className="mt-2.5 text-pretty text-sm leading-relaxed text-muted">
                    Open a specialization to see the roles, certifications, jobs and courses attached to it.
                  </p>
                </div>
                <Badge tone="neutral">
                  {subDomains.length} {subDomains.length === 1 ? 'path' : 'paths'}
                </Badge>
              </div>

              {loading && !activeStream ? (
                <div className="mt-6 space-y-4 border-t border-line pt-6">
                  {[0, 1, 2].map((item) => (
                    <Skeleton key={item} className="h-20" />
                  ))}
                </div>
              ) : subDomains.length === 0 ? (
                <EmptyState
                  className="mt-6"
                  icon={Compass}
                  title="No specializations published yet"
                  description="This branch does not have any active specializations in the catalogue right now."
                  action={
                    <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => void loadData()}>
                      Refresh
                    </Button>
                  }
                />
              ) : (
                <ul className="mt-6 divide-y divide-line border-y border-line">
                  {subDomains.map((subDomain, index) => {
                    const target = targetFor(subDomain);
                    return (
                      <li key={subDomain._id}>
                        <div className="grid gap-4 py-6 sm:grid-cols-[2.5rem_1fr_auto] sm:items-start">
                          <span className="font-display text-lg text-faint tabular">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h3 className="font-display text-xl font-semibold leading-snug text-ink">
                                {subDomain.name}
                              </h3>
                              {subDomain.durationWeeks ? (
                                <Badge tone="neutral">{subDomain.durationWeeks} weeks</Badge>
                              ) : null}
                            </div>
                            <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-muted">
                              {subDomain.description || 'Explore roles and courses in this specialization.'}
                            </p>
                            {subDomain.skills?.length > 0 ? (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {subDomain.skills.slice(0, 4).map((skill) => (
                                  <Badge key={skill} tone="neutral">
                                    {skill}
                                  </Badge>
                                ))}
                                {subDomain.skills.length > 4 ? (
                                  <Badge tone="neutral">+{subDomain.skills.length - 4}</Badge>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                          {target ? (
                            <Button
                              as={Link}
                              to={target}
                              variant="ghost"
                              size="sm"
                              icon={ArrowUpRight}
                              className="flex-row-reverse self-start"
                            >
                              Explore
                            </Button>
                          ) : (
                            <span className="self-start text-xs text-faint">Link unavailable</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* E. Activity, skills, courses */}
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="p-5 sm:p-6" as="section" aria-labelledby="activity-heading">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="activity-heading" className="font-display text-xl font-semibold tracking-tight text-ink">
                      Recent activity
                    </h2>
                    <p className="mt-1 text-sm text-muted">Applications and course updates.</p>
                  </div>
                </div>

                {activity.length === 0 ? (
                  <CompactEmpty
                    icon={Sparkles}
                    title="Nothing recorded yet"
                    actions={
                      <>
                        <Link to="/search" className="hover:underline">
                          Explore opportunities
                        </Link>
                        <button type="button" onClick={revealCourses} className="hover:underline">
                          Start a course
                        </button>
                        <Link to="/profile?tab=profile" className="hover:underline">
                          Track skills
                        </Link>
                      </>
                    }
                  >
                    Applications and course updates appear here as you work through the platform.
                  </CompactEmpty>
                ) : (
                  <ol className="mt-4 divide-y divide-line/70">
                    {activity.map((item) => (
                      <li key={item.id}>
                        <Link to={item.to} className="flex items-start gap-3 py-3 transition-colors hover:text-forest">
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-forest">
                            {item.kind === 'application' ? (
                              <Briefcase size={13} aria-hidden="true" />
                            ) : (
                              <BookOpen size={13} aria-hidden="true" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
                            <span className="mt-0.5 block truncate text-[11px] text-faint">{item.meta}</span>
                          </span>
                          <span className="shrink-0 text-[11px] text-faint">
                            {formatDate(item.date, { month: 'short', day: 'numeric' })}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>

              <Card className="p-5 sm:p-6" as="section" aria-labelledby="skills-heading">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="skills-heading" className="font-display text-xl font-semibold tracking-tight text-ink">
                      Skill progress
                    </h2>
                    <p className="mt-1 text-sm text-muted">Levels recorded on your profile.</p>
                  </div>
                  <Button as={Link} to="/profile?tab=profile" variant="ghost" size="sm">
                    Edit
                  </Button>
                </div>

                {skillProgress.length === 0 ? (
                  <CompactEmpty
                    icon={Target}
                    title="No skills tracked yet"
                    actions={
                      <>
                        <Link to="/profile?tab=profile" className="hover:underline">
                          Add a skill
                        </Link>
                        <button type="button" onClick={() => revealStage('skills')} className="hover:underline">
                          Browse mapped skills
                        </button>
                      </>
                    }
                  >
                    Record levels as you grow so role gaps stay visible.
                  </CompactEmpty>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {skillProgress.slice(0, 5).map((item) => (
                      <li key={item._id || item.skill}>
                        <div className="flex items-center justify-between gap-3">
                          <span className="truncate text-[13px] font-medium text-ink/90">{item.skill}</span>
                          <Badge tone={levelTone[item.level] || 'neutral'}>{item.level}</Badge>
                        </div>
                        <ProgressBar
                          value={levelPercent[item.level] || 0}
                          tone={item.level === 'Advanced' ? 'success' : item.level === 'Intermediate' ? 'warning' : 'info'}
                          className="mt-2"
                          label={`${item.skill} level`}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                {skillProgress.length > 5 ? (
                  <p className="mt-4 text-xs text-faint">+{skillProgress.length - 5} more on your profile.</p>
                ) : null}
              </Card>

              <Card className="p-5 sm:p-6" as="section" aria-labelledby="courses-heading">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="courses-heading" className="font-display text-xl font-semibold tracking-tight text-ink">
                      Course progress
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {totalCourses > 0
                        ? `${completedCourses} of ${totalCourses} completed`
                        : catalogueCourseCount
                          ? `${catalogueCourseCount} available in your catalogue`
                          : 'Courses you start appear here.'}
                    </p>
                  </div>
                  <Button as={Link} to="/profile?tab=progress" variant="ghost" size="sm">
                    View all
                  </Button>
                </div>

                {courseProgress.length === 0 ? (
                  <CompactEmpty
                    icon={BookOpen}
                    title="No courses started yet"
                    actions={
                      <>
                        <button type="button" onClick={revealCourses} className="hover:underline">
                          Browse catalogue courses
                        </button>
                        {firstTarget ? (
                          <Link to={firstTarget} className="hover:underline">
                            Open a specialization
                          </Link>
                        ) : null}
                      </>
                    }
                  >
                    Available courses and anything you start will be tracked here.
                  </CompactEmpty>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {courseProgress.slice(0, 4).map((item, index) => {
                      const roleId = courseRoleId(item);
                      const percentage = Math.round(Number(item.completionPercentage) || 0);
                      return (
                        <li key={item._id || `${courseTitle(item)}-${index}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium text-ink/90">{courseTitle(item)}</p>
                              <p className="mt-0.5 truncate text-[11px] text-faint">
                                {item.course?.provider || 'External provider'}
                                {item.isCompleted ? ' · Completed' : ''}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {item.isCompleted ? (
                                <CheckCircle2 size={14} className="text-forest" aria-label="Completed" />
                              ) : null}
                              <span className="tabular text-[13px] font-medium text-ink/90">{percentage}%</span>
                            </div>
                          </div>
                          <ProgressBar
                            value={percentage}
                            tone={item.isCompleted ? 'success' : 'accent'}
                            className="mt-2"
                            label={`${courseTitle(item)} progress`}
                          />
                          {roleId ? (
                            <Link
                              to={`/role/${roleId}`}
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-forest hover:underline"
                            >
                              {item.isCompleted ? 'Review roadmap' : 'Continue in roadmap'}
                              <ArrowRight size={11} aria-hidden="true" />
                            </Link>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>

            {/* Career profile snapshot */}
            <section aria-labelledby="profile-snapshot-heading">
              <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-8">
                <div>
                  <h2
                    id="profile-snapshot-heading"
                    className="font-display text-xl font-semibold tracking-tight text-ink"
                  >
                    Career profile
                  </h2>
                  <p className="mt-1 text-sm text-muted">A snapshot of your direction and momentum.</p>
                </div>
                <Button as={Link} to="/profile" variant="secondary" size="sm">
                  Open profile
                </Button>
              </div>
              <dl className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Branch', value: activeStream?.name || 'Not selected', icon: GraduationCap },
                  { label: 'Specializations', value: subDomains.length, icon: Compass },
                  { label: 'Interview rate', value: `${overview?.interviewRate ?? 0}%`, icon: TrendingUp },
                  { label: 'Courses completed', value: completedCourses, icon: Sparkles },
                ].map(({ label, value, icon: Icon }) => (
                  <div key={label} className="min-w-0">
                    <dt className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-forest">
                        <Icon size={15} aria-hidden="true" />
                      </span>
                      <span className="min-w-0">{label}</span>
                    </dt>
                    <dd className="mt-1 truncate text-sm font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Shortcuts */}
            <section aria-labelledby="shortcuts-heading">
              <h2 id="shortcuts-heading" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-faint">
                Shortcuts
              </h2>
              <div className="mt-4 grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-4">
                {shortcuts.map(({ label, description, to, icon: Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    className="group flex items-start gap-3 border-t border-line py-4 transition-colors hover:border-forest/40"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-forest transition-colors group-hover:bg-forest/[0.07]">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-ink">{label}</span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-faint">{description}</span>
                    </span>
                    <ArrowRight
                      size={14}
                      className="mt-1.5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-forest"
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
              <p className="mt-4 border-t border-line pt-4 text-[11px] text-faint">
                Progress figures come from your recorded courses, skills and application dates — nothing is estimated.
              </p>
            </section>
          </>
        )}
      </div>
    </PageTransition>
  );
};

export default Dashboard;
