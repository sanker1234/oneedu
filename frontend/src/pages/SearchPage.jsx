import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  MapPin,
  Play,
  Plus,
  Search,
  Target,
  Users,
  X,
} from 'lucide-react';
import API from '../api/axios';
import JobMatchDisplay from '../components/JobMatchDisplay';
import PageTransition from '../components/PageTransition';
import { Alert, Badge, Button, EmptyState, Skeleton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { cx, friendlyError } from '../lib/styles';
import {
  courseRoleLabel,
  courseRolePath,
  jobRoleLabel,
  roleContextLabel,
  salaryRangeLabel,
} from './searchResultUtils';

const emptyResults = { courses: [], jobs: [], roles: [], streams: [] };

const tabs = [
  { key: 'all', label: 'Everything', icon: Search },
  { key: 'courses', label: 'Courses', icon: BookOpen },
  { key: 'jobs', label: 'Jobs', icon: Briefcase },
  { key: 'roles', label: 'Roles', icon: Users },
];

const SearchSkeleton = () => (
  <div className="space-y-4" aria-label="Searching">
    {[0, 1, 2, 3].map((item) => (
      <div key={item} className="space-y-3 border-t border-line pt-5">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
    ))}
  </div>
);

const loadedJobCountMessage = (total, visible) =>
  total > 0 && visible !== total ? (
    <p className="text-[11px] text-faint">
      Showing {visible} of {total} matching openings
    </p>
  ) : null;

const SearchPage = () => {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(emptyResults);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [expandedJob, setExpandedJob] = useState(null);
  const [applyingTo, setApplyingTo] = useState(null);
  const [appliedJobs, setAppliedJobs] = useState({});
  const [applyMessage, setApplyMessage] = useState(null);
  const requestId = useRef(0);

  const searchData = useCallback(async (searchQuery) => {
    const trimmed = searchQuery.trim();
    const currentRequest = requestId.current + 1;
    requestId.current = currentRequest;

    if (trimmed.length < 2) {
      setResults(emptyResults);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data } = await API.get(`/user/search?q=${encodeURIComponent(trimmed)}`);
      if (requestId.current !== currentRequest) return;
      const payload = data?.data || {};
      setResults({
        courses: payload.courses || [],
        jobs: payload.jobs || [],
        roles: payload.roles || [],
        streams: payload.streams || [],
      });
    } catch (err) {
      if (requestId.current !== currentRequest) return;
      setError(friendlyError(err, 'Search is unavailable right now. Please try again.'));
    } finally {
      if (requestId.current === currentRequest) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      void searchData(query);
    }, 300);
    return () => clearTimeout(debounceTimer);
  }, [query, searchData]);

  useEffect(() => {
    setExpandedJob(null);
    setLocationFilter('all');
  }, [query]);

  const clearSearch = () => {
    requestId.current += 1;
    setQuery('');
    setResults(emptyResults);
    setError('');
    setLoading(false);
    setExpandedJob(null);
    setLocationFilter('all');
  };

  const handleApply = async (job) => {
    setApplyingTo(job._id);
    setApplyMessage(null);
    try {
      await API.post('/user/jobs/apply', { jobId: job._id });
      setAppliedJobs((prev) => ({ ...prev, [job._id]: true }));
      setApplyMessage({
        type: 'success',
        text: `Application submitted for ${job.title}${job.company ? ` at ${job.company}` : ''}.`,
        jobId: job._id,
      });
    } catch (err) {
      setApplyMessage({
        type: 'error',
        text: friendlyError(err, 'Failed to apply for this job. Please try again.'),
        jobId: job._id,
      });
    } finally {
      setApplyingTo(null);
    }
  };

  const jobLocations = useMemo(() => {
    const unique = new Set();
    for (const job of results.jobs) {
      if (job.location) unique.add(job.location);
    }
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [results.jobs]);

  const filteredJobs = useMemo(
    () =>
      locationFilter === 'all'
        ? results.jobs
        : results.jobs.filter((job) => job.location === locationFilter),
    [results.jobs, locationFilter]
  );

  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;
  const canSearch = trimmedQuery.length >= 2;

  const visibleCounts = {
    courses: results.courses.length,
    jobs: filteredJobs.length,
    roles: results.roles.length,
  };

  const showCourses = activeTab === 'all' || activeTab === 'courses';
  const showJobs = activeTab === 'all' || activeTab === 'jobs';
  const showRoles = activeTab === 'all' || activeTab === 'roles';

  const noResults =
    !loading &&
    !error &&
    canSearch &&
    visibleCounts.courses === 0 &&
    visibleCounts.jobs === 0 &&
    visibleCounts.roles === 0;

  const totalVisible = visibleCounts.courses + visibleCounts.jobs + visibleCounts.roles;

  return (
    <PageTransition>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <header className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Explore</p>
          <h1 className="mt-3 font-display text-[2.2rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[2.7rem]">
            Search the OneEdu catalogue.
          </h1>
          <p className="mt-3 text-pretty text-sm leading-relaxed text-muted sm:text-base">
            Roles, courses and openings from the live catalogue. Search by job title, skill, company or provider.
          </p>
        </header>

        <div className="relative mt-8 max-w-3xl">
          <Search
            size={19}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint"
            aria-hidden="true"
          />
          <label htmlFor="oneedu-search" className="sr-only">
            Search courses, jobs and roles
          </label>
          <input
            id="oneedu-search"
            type="text"
            placeholder="Search roles, skills, companies or providers…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            className="h-14 w-full rounded-xl border border-line bg-panel py-3.5 pl-11 pr-11 text-base text-ink shadow-soft placeholder:text-faint transition-colors focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/15"
          />
          {query ? (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink"
              aria-label="Clear search"
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {applyMessage ? (
          <Alert tone={applyMessage.type} onDismiss={() => setApplyMessage(null)} className="mt-6">
            {applyMessage.text}{' '}
            {applyMessage.type === 'success' ? (
              <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Link
                  to="/applications"
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:text-ink"
                >
                  View applications <ArrowRight size={12} aria-hidden="true" />
                </Link>
                <Link to="/resume" className="inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:text-ink">
                  Update resume
                </Link>
              </span>
            ) : null}
          </Alert>
        ) : null}

        {error ? (
          <Alert tone="error" onDismiss={() => setError('')} className="mt-6">
            {error}{' '}
            <button
              type="button"
              onClick={() => void searchData(query)}
              className="font-medium underline underline-offset-4 hover:text-ink"
            >
              Try again
            </button>
          </Alert>
        ) : null}

        {hasQuery && trimmedQuery.length === 1 ? (
          <p className="mt-5 text-sm text-faint">Keep typing — search needs at least two characters.</p>
        ) : null}

        {canSearch ? (
          <div className="mt-8 flex flex-col gap-3 border-b border-line pb-0 sm:flex-row sm:items-end sm:justify-between">
            <div role="tablist" aria-label="Search result types" className="flex max-w-full gap-5 overflow-x-auto">
              {tabs.map(({ key, label, icon: Icon }) => {
                const count =
                  key === 'all'
                    ? totalVisible
                    : key === 'jobs'
                      ? filteredJobs.length
                      : results[key]?.length || 0;
                const isActive = activeTab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(key)}
                    className={cx(
                      'inline-flex shrink-0 items-center gap-2 border-b-2 pb-3 text-[13px] font-medium transition-colors',
                      isActive
                        ? 'border-forest text-forest'
                        : 'border-transparent text-muted hover:border-line hover:text-ink'
                    )}
                  >
                    <Icon size={14} aria-hidden="true" />
                    {label}
                    <span className={cx('tabular text-[11px]', isActive ? 'text-forest' : 'text-faint')}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
            {results.streams.length > 0 ? (
              <p className="pb-3 text-[11px] text-faint">
                Branch matches:{' '}
                <span className="text-muted">{results.streams.map((stream) => stream.name).join(', ')}</span>
              </p>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className="mt-8">
            <SearchSkeleton />
          </div>
        ) : !canSearch && !error ? (
          <div className="mt-8">
            <EmptyState
              icon={Search}
              title="Start with a role, skill or company"
              description="For example, try “machine learning”, “cyber security”, “data analyst” or a company name."
            />
          </div>
        ) : !error && noResults ? (
          <div className="mt-8">
            <EmptyState
              icon={Search}
              title="No results found"
              description={`Nothing matched “${trimmedQuery}”. Try a different skill, role title, company or provider.`}
              action={
                <Button variant="secondary" size="sm" onClick={clearSearch}>
                  Clear search
                </Button>
              }
            />
          </div>
        ) : !error ? (
          <div className="mt-10 space-y-14">
            {/* Courses */}
            {showCourses && results.courses.length > 0 ? (
              <section aria-labelledby="search-courses-heading">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Learning</p>
                    <h2
                      id="search-courses-heading"
                      className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                    >
                      Courses <span className="text-base font-normal text-faint">({results.courses.length})</span>
                    </h2>
                  </div>
                  <Link
                    to="/profile?tab=progress"
                    className="hidden text-xs font-medium text-forest underline-offset-4 hover:underline sm:inline"
                  >
                    View course progress
                  </Link>
                </div>

                <ul className="mt-4 divide-y divide-line border-y border-line">
                  {results.courses.map((course) => {
                    const rolePath = courseRolePath(course);
                    const courseProgress = (user?.courseProgress || []).find(
                      (item) => String(item.course?._id || item.course || '') === String(course._id)
                    );
                    const learnLabel = courseProgress?.isCompleted
                      ? 'Review course'
                      : courseProgress
                        ? 'Continue learning'
                        : 'Start learning';
                    const learnPath = `/learn/${course._id}?q=${encodeURIComponent(query.trim())}`;
                    const titleContent = (
                      <>
                        <span className="break-words">{course.title}</span>
                        {!rolePath && course.link ? (
                          <ExternalLink size={13} className="ml-1.5 inline shrink-0 text-faint" aria-hidden="true" />
                        ) : null}
                      </>
                    );
                    return (
                      <li key={course._id} className="grid gap-4 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-semibold leading-snug text-ink">
                            {rolePath ? (
                              <Link to={rolePath} className="transition-colors hover:text-forest">
                                {titleContent}
                              </Link>
                            ) : course.link ? (
                              <a
                                href={course.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="transition-colors hover:text-forest"
                              >
                                {titleContent}
                              </a>
                            ) : (
                              titleContent
                            )}
                          </h3>
                          {course.description ? (
                            <p className="mt-1.5 line-clamp-2 max-w-2xl text-pretty text-[13px] leading-relaxed text-muted">
                              {course.description}
                            </p>
                          ) : null}
                          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
                            <span>{course.provider || 'Provider not listed'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{course.duration || course.durationLabel || 'Self-paced'}</span>
                            <span aria-hidden="true">·</span>
                            <span>Role: {courseRoleLabel(course)}</span>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:justify-end">
                          <Badge tone={course.type === 'Paid' ? 'warning' : 'success'}>
                            {course.type || 'Free'}
                          </Badge>
                          {course.videoLinks?.length > 0 || course.link ? (
                            <Link
                              to={learnPath}
                              state={{ course }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-forest underline-offset-4 hover:underline"
                            >
                              <Play size={11} aria-hidden="true" /> {learnLabel}
                            </Link>
                          ) : null}
                          {rolePath ? (
                            <Link
                              to={rolePath}
                              className="inline-flex items-center gap-1 text-xs font-medium text-forest underline-offset-4 hover:underline"
                            >
                              Roadmap <ArrowRight size={12} aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {/* Jobs */}
            {showJobs ? (
              <section aria-labelledby="search-jobs-heading">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Opportunities</p>
                    <h2
                      id="search-jobs-heading"
                      className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                    >
                      Jobs <span className="text-base font-normal text-faint">({filteredJobs.length})</span>
                    </h2>
                  </div>
                  {loadedJobCountMessage(results.jobs.length, filteredJobs.length)}
                </div>

                {results.jobs.length === 0 ? (
                  <EmptyState
                    className="mt-5"
                    icon={Briefcase}
                    title="No jobs matched"
                    description="Try a broader role title or a skill instead of a full phrase."
                  />
                ) : filteredJobs.length === 0 ? (
                  <EmptyState
                    className="mt-5"
                    icon={Briefcase}
                    title="No jobs at this location"
                    description="Try clearing the location filter to see all matching jobs."
                    action={
                      <Button variant="secondary" size="sm" onClick={() => setLocationFilter('all')}>
                        Show all locations
                      </Button>
                    }
                  />
                ) : (
                  <div className={cx('mt-5', activeTab === 'jobs' && 'lg:grid lg:grid-cols-[13rem_1fr] lg:gap-10')}>
                    {activeTab === 'jobs' ? (
                      <aside className="mb-6 lg:mb-0">
                        <div className="lg:sticky lg:top-24">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">Location</p>
                          <div className="mt-3 flex flex-wrap gap-1.5 lg:flex-col lg:gap-1">
                            <button
                              type="button"
                              onClick={() => setLocationFilter('all')}
                              className={cx(
                                'rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
                                locationFilter === 'all'
                                  ? 'bg-forest/[0.08] font-medium text-forest'
                                  : 'text-muted hover:bg-ink/[0.04] hover:text-ink'
                              )}
                            >
                              All locations ({results.jobs.length})
                            </button>
                            {jobLocations.map((location) => (
                              <button
                                key={location}
                                type="button"
                                onClick={() => setLocationFilter((current) => (current === location ? 'all' : location))}
                                className={cx(
                                  'rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
                                  locationFilter === location
                                    ? 'bg-forest/[0.08] font-medium text-forest'
                                    : 'text-muted hover:bg-ink/[0.04] hover:text-ink'
                                )}
                              >
                                {location}
                              </button>
                            ))}
                          </div>
                          <p className="mt-5 border-t border-line pt-4 text-[11px] leading-relaxed text-faint">
                            Location filters come from the current result set. Apply and match checks stay in this
                            workspace.
                          </p>
                        </div>
                      </aside>
                    ) : null}

                    <div className="divide-y divide-line border-y border-line">
                      {filteredJobs.map((job) => {
                        const isExpanded = expandedJob === job._id;
                        const isApplied = Boolean(appliedJobs[job._id]);
                        const isApplying = applyingTo === job._id;
                        const jobError = applyMessage?.type === 'error' && applyMessage.jobId === job._id;
                        return (
                          <article key={job._id} className="py-6">
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <h3 className="font-display text-xl font-semibold leading-snug text-ink">{job.title}</h3>
                                <p className="mt-1 text-[13px] font-medium text-forest">
                                  {job.company || 'Company not listed'}
                                </p>
                                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
                                  {job.location ? (
                                    <span className="inline-flex items-center gap-1">
                                      <MapPin size={11} aria-hidden="true" /> {job.location}
                                    </span>
                                  ) : null}
                                  {job.employmentType ? (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{job.employmentType}</span>
                                    </>
                                  ) : null}
                                  <span aria-hidden="true">·</span>
                                  <span>Role: {jobRoleLabel(job)}</span>
                                </p>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                <Badge tone="success">{salaryRangeLabel(job)}</Badge>
                                {isApplied ? (
                                  <Badge tone="success" icon={CheckCircle2}>
                                    Applied
                                  </Badge>
                                ) : null}
                              </div>
                            </div>

                            {job.description ? (
                              <p
                                className={cx(
                                  'mt-3 max-w-3xl text-pretty text-[13px] leading-relaxed text-muted',
                                  !isExpanded && 'line-clamp-2'
                                )}
                              >
                                {job.description}
                              </p>
                            ) : null}

                            {job.requirements?.length > 0 ? (
                              <div className="mt-3.5 flex flex-wrap gap-1.5">
                                {job.requirements.slice(0, isExpanded ? undefined : 5).map((skill) => (
                                  <Badge key={skill} tone="neutral">
                                    {skill}
                                  </Badge>
                                ))}
                                {!isExpanded && job.requirements.length > 5 ? (
                                  <Badge tone="neutral">+{job.requirements.length - 5}</Badge>
                                ) : null}
                              </div>
                            ) : null}

                            {jobError ? (
                              <Alert tone="error" className="mt-4">
                                {applyMessage.text}
                              </Alert>
                            ) : null}

                            <div className="mt-4 flex flex-wrap items-center gap-2.5">
                              <Button
                                type="button"
                                size="sm"
                                loading={isApplying}
                                disabled={isApplying || isApplied}
                                icon={isApplied ? CheckCircle2 : Plus}
                                onClick={() => void handleApply(job)}
                              >
                                {isApplied ? 'Applied' : isApplying ? 'Applying…' : 'Apply'}
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                icon={Target}
                                onClick={() => setExpandedJob(isExpanded ? null : job._id)}
                                aria-expanded={isExpanded}
                                aria-controls={`job-details-${job._id}`}
                              >
                                {isExpanded ? 'Hide match details' : 'Check match'}
                                <ChevronDown
                                  size={14}
                                  aria-hidden="true"
                                  className={cx('transition-transform duration-200', isExpanded && 'rotate-180')}
                                />
                              </Button>
                              {job.link ? (
                                <a
                                  href={job.link}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-ink/[0.04] hover:text-ink"
                                >
                                  Original listing <ExternalLink size={12} aria-hidden="true" />
                                </a>
                              ) : null}
                              <Link
                                to="/resume"
                                className="text-xs font-medium text-faint underline-offset-4 transition-colors hover:text-ink hover:underline sm:ml-auto"
                              >
                                Prepare resume
                              </Link>
                            </div>

                            {isExpanded ? (
                              <div id={`job-details-${job._id}`} className="mt-4 border-t border-line pt-4">
                                <JobMatchDisplay jobId={job._id} />
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            ) : null}

            {/* Roles */}
            {showRoles && results.roles.length > 0 ? (
              <section aria-labelledby="search-roles-heading">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Directions</p>
                  <h2
                    id="search-roles-heading"
                    className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                  >
                    Roles <span className="text-base font-normal text-faint">({results.roles.length})</span>
                  </h2>
                </div>

                <ul className="mt-4 divide-y divide-line border-y border-line">
                  {results.roles.map((role) => (
                    <li key={role._id} className="grid gap-4 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold leading-snug text-ink">
                          <Link to={`/role/${role._id}`} className="transition-colors hover:text-forest">
                            {role.title}
                          </Link>
                        </h3>
                        <p className="mt-1 text-[11px] text-faint">{roleContextLabel(role)}</p>
                        {role.description ? (
                          <p className="mt-2 line-clamp-2 max-w-2xl text-pretty text-[13px] leading-relaxed text-muted">
                            {role.description}
                          </p>
                        ) : null}
                        {(role.skills || []).length > 0 ? (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {role.skills.slice(0, 4).map((skill) => (
                              <Badge key={skill} tone="neutral">
                                {skill}
                              </Badge>
                            ))}
                            {role.skills.length > 4 ? <Badge tone="neutral">+{role.skills.length - 4}</Badge> : null}
                          </div>
                        ) : null}
                      </div>
                      <Link
                        to={`/role/${role._id}`}
                        className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-forest underline-offset-4 hover:underline"
                      >
                        Open roadmap <ArrowRight size={12} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}

        {!loading &&
        !error &&
        canSearch &&
        activeTab === 'all' &&
        results.courses.length === 0 &&
        results.jobs.length === 0 &&
        results.roles.length === 0 &&
        results.streams.length > 0 ? (
          <p className="mt-6 text-sm text-muted">
            Only branch names matched. Try a more specific skill, role or company.
          </p>
        ) : null}
      </div>
    </PageTransition>
  );
};

export default SearchPage;
