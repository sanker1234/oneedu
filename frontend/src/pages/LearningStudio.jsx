import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  ListVideo,
  Play,
  Target,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import YouTubePlayer from '../components/YouTubePlayer';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ProgressBar,
  Skeleton,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useDeclareActiveStream } from '../context/ActiveStreamContext';
import { cx, formatDate, friendlyError } from '../lib/styles';
import { directYouTubeUrl, parseYouTubeUrl } from '../lib/youtube';

const entityId = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object') return value._id || value.id || null;
  return null;
};

const normalizeCertifications = (course) => {
  if (!course) return [];
  if (Array.isArray(course.certifications) && course.certifications.length > 0) {
    return course.certifications
      .map((cert, index) => ({
        key: cert._id || cert.link || `${cert.name || 'cert'}-${index}`,
        name: cert.name || cert.label || 'Certification',
        issuer: cert.issuer || '',
        level: cert.level || '',
        link: cert.link || cert.url || '',
      }))
      .filter((cert) => cert.name);
  }
  if (Array.isArray(course.certificateLinks)) {
    return course.certificateLinks
      .map((cert, index) => ({
        key: cert._id || cert.url || `${cert.label || 'cert'}-${index}`,
        name: cert.label || cert.name || 'Certification',
        issuer: cert.issuer || '',
        level: cert.level || '',
        link: cert.url || cert.link || '',
      }))
      .filter((cert) => cert.name);
  }
  return [];
};

const lessonsForCourse = (course) => {
  if (!course) return [];
  const links = Array.isArray(course.videoLinks) ? course.videoLinks : [];
  if (links.length > 0) {
    return links
      .map((video, index) => ({
        id: video._id || video.url || `lesson-${index + 1}`,
        title: video.title || `Lesson ${index + 1}`,
        description: video.description || '',
        url: video.url || '',
        provider: video.provider || 'YouTube',
      }))
      .filter((lesson) => lesson.url || lesson.title);
  }
  // Some existing courses only carry their YouTube URL in `link`.
  if (course.link && parseYouTubeUrl(course.link)) {
    return [
      {
        id: 'course-video',
        title: course.title || 'Lesson 1',
        description: '',
        url: course.link,
        provider: course.provider || 'YouTube',
      },
    ];
  }
  return [];
};

const StudioSkeleton = () => (
  <div className="space-y-8" aria-label="Loading course">
    <div className="flex items-center justify-between gap-3">
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-6 w-24" />
    </div>
    <div className="space-y-3 border-b border-line pb-8">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <div className="flex gap-2">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-6 w-28" />
      </div>
    </div>
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="aspect-video w-full rounded-card" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
      <div className="space-y-3">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-24 w-full rounded-card" />
      </div>
    </div>
  </div>
);

const LearningStudio = () => {
  const { courseId } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, updateUser } = useAuth();

  const roleParam = searchParams.get('role') || '';
  const streamParam = searchParams.get('stream') || '';
  const subStreamParam = searchParams.get('substream') || '';
  const queryParam = searchParams.get('q') || '';

  const [course, setCourse] = useState(null);
  const [context, setContext] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lessonIndex, setLessonIndex] = useState(0);
  const [savingProgress, setSavingProgress] = useState(false);
  const [progressMessage, setProgressMessage] = useState(null);

  const requestRef = useRef(0);
  const startTrackedRef = useRef(null);
  const activeStreamId = entityId(course?.stream) || context.streamId || '';

  useDeclareActiveStream(activeStreamId);

  const loadCourse = useCallback(async () => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setLoading(true);
    setError('');
    setProgressMessage(null);

    const stateCourse = location.state?.course;
    const stateContext = location.state?.context || {};
    if (stateCourse && String(stateCourse._id) === String(courseId)) {
      setCourse(stateCourse);
      setContext(stateContext);
      setLoading(false);
      return;
    }

    try {
      if (roleParam) {
        const { data } = await API.get(`/user/role-details/${encodeURIComponent(roleParam)}`);
        if (requestRef.current !== requestId) return;
        const roleData = data?.data || {};
        const found = (roleData.courses || []).find((item) => String(item._id) === String(courseId));
        if (!found) {
          setCourse(null);
          setError('This course is not part of that role roadmap any more. Open it from the course catalogue instead.');
          return;
        }
        setCourse(found);
        setContext({
          roleTitle: roleData.title || '',
          subDomainName: roleData.subDomain?.name || '',
          roleId: entityId(roleData._id) || roleParam,
          streamId: entityId(roleData.subDomain?.stream) || '',
          returnTo: `/role/${roleParam}`,
          returnLabel: roleData.title ? `Back to ${roleData.title}` : 'Back to career roadmap',
        });
        return;
      }

      if (streamParam && subStreamParam) {
        const { data } = await API.get(
          `/user/streams/${encodeURIComponent(streamParam)}/substreams/${encodeURIComponent(subStreamParam)}/courses`
        );
        if (requestRef.current !== requestId) return;
        const payload = data?.data || {};
        const found = (payload.courses || []).find((item) => String(item._id) === String(courseId));
        if (!found) {
          setCourse(null);
          setError('This course is no longer listed under that specialization. Open it from the course catalogue instead.');
          return;
        }
        setCourse(found);
        setContext({
          streamName: payload.stream?.name || '',
          subDomainName: payload.subStream?.name || '',
          streamId: entityId(payload.stream) || '',
          returnTo: `/streams/${streamParam}/substreams/${subStreamParam}`,
          returnLabel: payload.subStream?.name ? `Back to ${payload.subStream.name}` : 'Back to specialization',
        });
        return;
      }

      if (queryParam.trim().length >= 2) {
        const { data } = await API.get(`/user/search?q=${encodeURIComponent(queryParam.trim())}`);
        if (requestRef.current !== requestId) return;
        const found = (data?.data?.courses || []).find((item) => String(item._id) === String(courseId));
        if (!found) {
          setCourse(null);
          setError('This course could not be found in that catalogue search. Open it again from the catalogue.');
          return;
        }
        setCourse(found);
        setContext({
          roleTitle: typeof found.role === 'object' && found.role ? found.role.title || '' : '',
          roleId: entityId(found.role),
          streamId: entityId(found.stream) || '',
          returnTo: '/search',
          returnLabel: 'Back to course catalogue',
        });
        return;
      }

      setCourse(null);
      setError('Open this course from the course catalogue, a specialization or a role roadmap so its details can load.');
    } catch (err) {
      if (requestRef.current !== requestId) return;
      setCourse(null);
      setError(friendlyError(err, 'Could not load this course.'));
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, [courseId, roleParam, streamParam, subStreamParam, queryParam, location.state]);

  useEffect(() => {
    void loadCourse();
  }, [loadCourse]);

  const lessons = useMemo(() => lessonsForCourse(course), [course]);

  // Restore the last opened lesson for multi-lesson courses (single-video
  // courses always stay on their only lesson).
  useEffect(() => {
    if (!course) return;
    let stored = null;
    try {
      stored = window.localStorage.getItem(`oneedu:learn:lesson:${courseId}`);
    } catch {
      stored = null;
    }
    const value = Number(stored);
    const max = Math.max(0, lessons.length - 1);
    if (Number.isInteger(value) && value >= 0 && value <= max) setLessonIndex(value);
    else setLessonIndex(0);
  }, [course, courseId, lessons.length]);

  // Progress comes from the existing course-progress API via the signed-in
  // user's populated courseProgress list, with the freshly loaded course as
  // a fallback.
  const progress = useMemo(() => {
    const list = user?.courseProgress || [];
    const entry = list.find((item) => String(entityId(item.course) || '') === String(courseId));
    if (entry) return entry;
    if (course?.progress && String(entityId(course.progress.course) || courseId) === String(courseId)) {
      return course.progress;
    }
    return null;
  }, [user?.courseProgress, course?.progress, courseId]);

  const isCompleted = Boolean(progress?.isCompleted);
  const completionPct = Math.round(Number(progress?.completionPercentage) || 0);

  // Track the course start once through the existing course-progress endpoint.
  // It never marks a course complete; completion is only set by the learner.
  useEffect(() => {
    if (!course || !courseId || progress) return;
    if (startTrackedRef.current === courseId) return;
    startTrackedRef.current = courseId;
    API.post('/user/course-progress', { courseId, completionPercentage: 0, isCompleted: false })
      .then(({ data }) => {
        if (data?.data) updateUser(data.data);
      })
      .catch(() => {
        startTrackedRef.current = null;
        setProgressMessage({
          tone: 'error',
          text: 'Could not record this course as started. You can still watch the video.',
        });
      });
  }, [course, courseId, progress, updateUser]);

  const handleProgress = async (completionPercentage, completed) => {
    setSavingProgress(true);
    setProgressMessage(null);
    try {
      const { data } = await API.post('/user/course-progress', {
        courseId,
        completionPercentage,
        isCompleted: completed,
      });
      if (data?.data) updateUser(data.data);
      setProgressMessage({
        tone: 'success',
        text: completed
          ? `Marked “${course?.title || 'this course'}” as completed.`
          : `Saved ${completionPercentage}% progress for “${course?.title || 'this course'}”.`,
      });
    } catch (err) {
      setProgressMessage({
        tone: 'error',
        text: friendlyError(err, 'Could not save your progress. Please try again.'),
      });
    } finally {
      setSavingProgress(false);
    }
  };

  const goToLesson = (index) => {
    if (lessons.length === 0) return;
    const max = Math.max(0, lessons.length - 1);
    const next = Math.min(Math.max(index, 0), max);
    setLessonIndex(next);
    try {
      window.localStorage.setItem(`oneedu:learn:lesson:${courseId}`, String(next));
    } catch {
      // Ignore storage failures (private mode etc.).
    }
    const playerSection = document.getElementById('lesson-player');
    if (playerSection) {
      const reduceMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      playerSection.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  };

  const currentLessonIndex = lessons.length > 0 ? Math.min(lessonIndex, lessons.length - 1) : 0;
  const currentLesson = lessons[currentLessonIndex] || null;
  const hasPrev = lessons.length > 1 && currentLessonIndex > 0;
  const hasNext = lessons.length > 1 && currentLessonIndex < lessons.length - 1;

  const roleId = context.roleId || entityId(course?.role) || roleParam || null;
  const roleTitle =
    context.roleTitle ||
    (typeof course?.role === 'object' && course?.role ? course.role.title || '' : '') ||
    '';
  const streamName = context.streamName || '';
  const subDomainName = context.subDomainName || '';
  const provider = course?.provider || 'Provider not listed';
  const level = course?.level || '';
  const duration = course?.durationLabel || course?.duration || '';
  const skills = useMemo(() => {
    if (!course) return [];
    if (Array.isArray(course.skillsCovered) && course.skillsCovered.length > 0) return course.skillsCovered;
    return course.skill ? [course.skill] : [];
  }, [course]);
  const certifications = useMemo(() => normalizeCertifications(course), [course]);
  const learningObjectives = Array.isArray(course?.learningObjectives)
    ? course.learningObjectives.filter(Boolean)
    : [];
  const directLink = currentLesson ? directYouTubeUrl(currentLesson.url) : null;
  const directLinkIsYouTube = Boolean(currentLesson && parseYouTubeUrl(currentLesson.url));

  const returnTo =
    context.returnTo ||
    (roleId && (roleParam || roleTitle)
      ? `/role/${roleId}`
      : streamParam && subStreamParam
        ? `/streams/${streamParam}/substreams/${subStreamParam}`
        : '/search');
  const returnLabel =
    context.returnLabel ||
    (roleTitle
      ? `Back to ${roleTitle}`
      : streamParam && subStreamParam
        ? subDomainName
          ? `Back to ${subDomainName}`
          : 'Back to specialization'
        : 'Back to course catalogue');

  if (loading) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <StudioSkeleton />
        </div>
      </PageTransition>
    );
  }

  if (error || !course) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-3xl space-y-5 px-4 py-10 sm:px-6">
          <ErrorState
            title="Course unavailable"
            message={error || 'The course you requested could not be loaded.'}
            onRetry={() => void loadCourse()}
          />
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button as={Link} to="/search" variant="secondary" size="sm" icon={BookOpen}>
              Browse catalogue
            </Button>
            <Button as={Link} to="/dashboard" variant="ghost" size="sm" icon={ArrowLeft}>
              Back to dashboard
            </Button>
          </div>
        </div>
      </PageTransition>
    );
  }

  const breadcrumbParts = [streamName, subDomainName, roleTitle].filter(Boolean);

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Back navigation + completion state */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={returnTo}
            className="inline-flex items-center gap-2 rounded-md text-[13px] text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft size={15} aria-hidden="true" /> {returnLabel}
          </Link>
          {isCompleted ? (
            <Badge tone="success" icon={CheckCircle2}>
              Course completed
            </Badge>
          ) : progress ? (
            <Badge tone="info">In progress · {completionPct}%</Badge>
          ) : null}
        </div>

        {/* Course header */}
        <header className="mt-6 border-b border-line pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">
              Learning Studio
            </span>
            {breadcrumbParts.length > 0 ? (
              <>
                <span className="text-xs text-faint" aria-hidden="true">
                  /
                </span>
                <span className="text-[11px] font-medium text-muted">
                  {breadcrumbParts.join(' · ')}
                </span>
              </>
            ) : null}
          </div>
          <h1 className="mt-3 max-w-4xl text-balance font-display text-[2.2rem] font-semibold leading-[1.04] tracking-tight text-ink sm:text-[2.9rem]">
            {course.title}
          </h1>
          {course.description ? (
            <p className="mt-4 max-w-3xl text-pretty text-[0.98rem] leading-relaxed text-muted">
              {course.description}
            </p>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            {level ? (
              <Badge tone={level === 'Advanced' ? 'success' : level === 'Intermediate' ? 'warning' : 'info'}>
                {level}
              </Badge>
            ) : null}
            {course.type ? (
              <Badge tone={course.type === 'Paid' ? 'warning' : 'success'}>{course.type}</Badge>
            ) : null}
            <span className="text-[11px] font-medium text-muted">{provider}</span>
            {duration ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-faint">
                <Clock size={12} aria-hidden="true" /> {duration}
              </span>
            ) : null}
            {lessons.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-faint">
                <ListVideo size={12} aria-hidden="true" /> {lessons.length}{' '}
                {lessons.length === 1 ? 'lesson' : 'lessons'}
              </span>
            ) : null}
          </div>
        </header>

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
          {/* Video workspace */}
          <main className="min-w-0">
            <section id="lesson-player" aria-labelledby="now-watching-heading" className="scroll-mt-24">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">
                    Now watching
                  </p>
                  <h2
                    id="now-watching-heading"
                    className="mt-1.5 font-display text-[1.55rem] font-semibold leading-snug tracking-tight text-ink"
                  >
                    {currentLesson?.title || 'Lesson video'}
                  </h2>
                  {currentLesson?.description ? (
                    <p className="mt-1.5 max-w-2xl text-pretty text-[13px] leading-relaxed text-muted">
                      {currentLesson.description}
                    </p>
                  ) : null}
                </div>
                {lessons.length > 0 ? (
                  <span className="shrink-0 text-[11px] tabular text-faint">
                    Lesson {currentLessonIndex + 1} of {lessons.length}
                  </span>
                ) : null}
              </div>

              <div className="mt-4">
                {lessons.length > 0 ? (
                  <YouTubePlayer
                    key={currentLesson?.id || currentLesson?.url || 'lesson'}
                    sourceUrl={currentLesson?.url || ''}
                    title={currentLesson?.title || course.title || 'Lesson video'}
                  />
                ) : (
                  <EmptyState
                    icon={BookOpen}
                    title="No video lesson listed yet"
                    description="This course does not include a YouTube lesson in the catalogue. You can still open the full course on its provider's site."
                    action={
                      course.link ? (
                        <Button
                          as="a"
                          href={course.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          variant="secondary"
                          size="sm"
                        >
                          Open course page
                        </Button>
                      ) : null
                    }
                  />
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!hasPrev}
                    onClick={() => goToLesson(currentLessonIndex - 1)}
                  >
                    <ArrowLeft size={14} aria-hidden="true" /> Previous lesson
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!hasNext}
                    onClick={() => goToLesson(currentLessonIndex + 1)}
                  >
                    Next lesson <ArrowRight size={14} aria-hidden="true" />
                  </Button>
                </div>
                {directLink ? (
                  <a
                    href={directLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-forest underline-offset-4 hover:underline"
                  >
                    {directLinkIsYouTube ? 'Watch on YouTube' : 'Open original link'}{' '}
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : null}
              </div>
              {lessons.length === 1 ? (
                <p className="mt-2 text-xs leading-relaxed text-faint">
                  This course currently has a single video lesson. Previous and next become available when more
                  lessons are added to the catalogue.
                </p>
              ) : null}
            </section>
          </main>

          {/* Lesson navigation + progress */}
          <aside className="min-w-0 space-y-8">
            <section aria-labelledby="lessons-heading">
              <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
                <h2
                  id="lessons-heading"
                  className="font-display text-xl font-semibold tracking-tight text-ink"
                >
                  Lessons
                </h2>
                <span className="text-[11px] tabular text-faint">
                  {lessons.length} {lessons.length === 1 ? 'lesson' : 'lessons'}
                </span>
              </div>
              {lessons.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  No lessons are listed for this course yet.
                </p>
              ) : (
                <ol className="divide-y divide-line border-b border-line">
                  {lessons.map((lesson, index) => {
                    const isCurrent = index === currentLessonIndex;
                    const isDone = isCompleted && lessons.length === 1;
                    return (
                      <li key={lesson.id}>
                        <button
                          type="button"
                          onClick={() => goToLesson(index)}
                          aria-current={isCurrent ? 'true' : undefined}
                          className={cx(
                            'group flex w-full items-start gap-3 py-3 text-left transition-colors',
                            isCurrent ? 'text-ink' : 'text-muted hover:text-ink'
                          )}
                        >
                          <span
                            className={cx(
                              'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] tabular',
                              isCurrent
                                ? 'border-forest/35 bg-forest text-cream'
                                : 'border-line bg-panel text-faint'
                            )}
                            aria-hidden="true"
                          >
                            {isDone ? (
                              <CheckCircle2 size={13} />
                            ) : isCurrent ? (
                              <Play size={11} />
                            ) : (
                              String(index + 1).padStart(2, '0')
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span
                              className={cx(
                                'block text-[13px] leading-snug [overflow-wrap:anywhere]',
                                isCurrent && 'font-medium text-ink'
                              )}
                            >
                              {lesson.title}
                            </span>
                            {lesson.description ? (
                              <span className="mt-1 block text-[11px] leading-relaxed text-muted [overflow-wrap:anywhere]">
                                {lesson.description}
                              </span>
                            ) : null}
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                              <span>{lesson.provider || 'YouTube'}</span>
                              {isCurrent ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-forest">Now watching</span>
                                </>
                              ) : null}
                              {isDone ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-forest">Completed</span>
                                </>
                              ) : null}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <section
              aria-labelledby="progress-heading"
              className="rounded-card border border-line bg-raised/40 p-5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2
                  id="progress-heading"
                  className="font-display text-xl font-semibold tracking-tight text-ink"
                >
                  Your progress
                </h2>
                <span
                  className={cx(
                    'tabular text-sm font-medium',
                    isCompleted ? 'text-forest' : 'text-ink'
                  )}
                >
                  {completionPct}%
                </span>
              </div>
              <ProgressBar
                value={completionPct}
                tone={isCompleted ? 'success' : 'accent'}
                className="mt-3"
                label={`${course.title} course progress`}
              />
              <p className="mt-2 text-[11px] leading-relaxed text-faint">
                {isCompleted
                  ? 'Recorded as completed. You can mark it in progress again at any time.'
                  : progress
                    ? 'Progress is recorded only when you mark it below. Watching the video does not mark a course complete.'
                    : 'Course started. Progress is recorded only when you mark it below.'}
              </p>
              {progress?.startedAt ? (
                <p className="mt-1.5 text-[11px] text-faint">
                  Started {formatDate(progress.startedAt)}
                  {isCompleted && progress.completedAt
                    ? ` · Completed ${formatDate(progress.completedAt)}`
                    : ''}
                </p>
              ) : null}

              <div
                className="mt-4 grid grid-cols-4 gap-1.5"
                role="group"
                aria-label={`Set progress for ${course.title}`}
              >
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleProgress(pct, pct === 100)}
                    disabled={savingProgress}
                    aria-pressed={completionPct === pct && !isCompleted ? true : undefined}
                    className={cx(
                      'rounded-md border py-1.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      completionPct === pct
                        ? 'border-forest/45 bg-forest/[0.08] text-forest'
                        : 'border-line bg-panel text-muted hover:border-forest/30 hover:text-ink'
                    )}
                  >
                    {pct}%
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant={isCompleted ? 'secondary' : 'primary'}
                size="sm"
                loading={savingProgress}
                icon={isCompleted ? CheckCircle2 : Circle}
                onClick={() => handleProgress(isCompleted ? 0 : 100, !isCompleted)}
                disabled={savingProgress}
                className="mt-2.5 w-full"
              >
                {isCompleted ? 'Mark incomplete' : 'Mark course complete'}
              </Button>

              {progressMessage ? (
                <Alert
                  tone={progressMessage.tone}
                  className="mt-3"
                  onDismiss={() => setProgressMessage(null)}
                >
                  {progressMessage.text}
                </Alert>
              ) : null}
            </section>
          </aside>
        </div>

        {/* Course information — separate editorial sections, not repeated cards */}
        <section
          aria-labelledby="course-information-heading"
          className="mt-12 border-t border-line pt-8"
        >
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">
                Course information
              </p>
              <h2
                id="course-information-heading"
                className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
              >
                About this course
              </h2>
            </div>
            {roleId ? (
              <Badge tone="neutral" icon={Target}>
                Career mapped
              </Badge>
            ) : null}
          </div>

          <div className="mt-6 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                Description
              </h3>
              <p className="mt-2 text-pretty text-[13px] leading-relaxed text-muted">
                {course.description || 'No description is listed for this course in the catalogue.'}
              </p>
            </div>

            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                Skills covered
              </h3>
              {skills.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <Badge key={skill} tone="neutral">
                      {skill}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[13px] text-muted">No skills are listed for this course.</p>
              )}
            </div>

            <div>
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                Related career role
              </h3>
              {roleId ? (
                <Link
                  to={`/role/${roleId}`}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-forest underline-offset-4 hover:underline"
                >
                  {roleTitle || 'View role roadmap'} <ArrowRight size={13} aria-hidden="true" />
                </Link>
              ) : (
                <p className="mt-2 text-[13px] text-muted">This course is not linked to a role yet.</p>
              )}
            </div>

            {learningObjectives.length > 0 ? (
              <div>
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                  Learning objectives
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-muted">
                  {learningObjectives.map((objective, index) => (
                    <li key={`${index}-${objective}`}>{objective}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div>
              <h3 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                <Award size={12} aria-hidden="true" /> Certifications
              </h3>
              {certifications.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {certifications.map((cert) => (
                    <li key={cert.key} className="text-[13px] leading-relaxed">
                      {cert.link ? (
                        <a
                          href={cert.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-forest underline-offset-4 hover:underline"
                        >
                          {cert.name} <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-ink/85">{cert.name}</span>
                      )}
                      <span className="mt-0.5 block text-[11px] text-faint">
                        {[cert.issuer, cert.level].filter(Boolean).join(' · ') || 'Credential linked to this course'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[13px] text-muted">No certifications are linked to this course.</p>
              )}
            </div>

            {course.link ? (
              <div>
                <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                  Source course
                </h3>
                <a
                  href={course.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-forest underline-offset-4 hover:underline"
                >
                  Open on {provider} <ExternalLink size={12} aria-hidden="true" />
                </a>
                <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
                  {course.type === 'Paid'
                    ? 'The full course may require enrollment on the provider site.'
                    : 'You can continue to the full course on the provider site.'}
                </p>
              </div>
            ) : null}
          </div>

          <div className="mt-8 border-t border-line pt-5">
            <Link
              to={returnTo}
              className="inline-flex items-center gap-2 rounded-md text-[13px] font-medium text-forest underline-offset-4 hover:underline"
            >
              <ArrowLeft size={14} aria-hidden="true" /> {returnLabel}
            </Link>
          </div>
        </section>
      </div>
    </PageTransition>
  );
};

export default LearningStudio;
