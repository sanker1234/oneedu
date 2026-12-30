import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  ListChecks,
  MapPin,
  Play,
  Sparkles,
  TrendingUp,
  Video,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ProgressBar,
  Skeleton,
} from '../components/ui';
import { cx, friendlyError } from '../lib/styles';
import { salaryRangeLabel } from './searchResultUtils';

const DetailSkeleton = () => (
  <div className="space-y-8" aria-label="Loading specialization">
    <Skeleton className="h-4 w-40" />
    <div className="space-y-3 border-b border-line pb-8">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
    <div className="grid gap-10 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-4">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-card" />
    </div>
  </div>
);

const SubStreamDetails = () => {
  const { streamSlug, subStreamSlug } = useParams();
  const [context, setContext] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await API.get(
        `/user/streams/${encodeURIComponent(streamSlug)}/substreams/${encodeURIComponent(subStreamSlug)}/courses`
      );
      setContext(data?.data || null);
    } catch (err) {
      setError(friendlyError(err, 'Unable to load this specialization right now.'));
    } finally {
      setLoading(false);
    }
  }, [streamSlug, subStreamSlug]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  if (loading) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <DetailSkeleton />
        </div>
      </PageTransition>
    );
  }

  if (error || !context) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-3xl space-y-5 px-4 py-10 sm:px-6">
          <ErrorState
            title="Specialization unavailable"
            message={error || 'This specialization could not be found.'}
            onRetry={() => void fetchData()}
          />
          <div className="text-center">
            <Button as={Link} to="/dashboard" variant="secondary" icon={ArrowLeft}>
              Back to dashboard
            </Button>
          </div>
        </div>
      </PageTransition>
    );
  }

  const { stream, subStream, roles = [], courses = [], jobs = [] } = context;

  const legacyCertifications = (subStream?.recommendedCertifications || []).map((cert, index) => ({
    ...cert,
    _id: cert._id || `legacy-${index}`,
    examUrl: cert.examUrl,
    fee: cert.fee || 'Not listed',
    verificationStatus: 'unverified',
  }));
  const managedCertifications = (context.certifications || []).map((cert) => ({
    ...cert,
    examUrl: cert.examUrl || cert.officialUrl,
    fee: cert.amount == null ? 'Not listed' : `${cert.amount} ${cert.currency || ''}`.trim(),
    verificationStatus: cert.verificationStatus || 'unverified',
  }));
  const certifications = [...legacyCertifications, ...managedCertifications];
  const prerequisites = subStream?.prerequisites?.length
    ? subStream.prerequisites
    : ['Open to motivated learners'];
  const outcomes = subStream?.skillOutcomes?.length ? subStream.skillOutcomes : ['Specialist portfolio'];

  return (
    <PageTransition>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-[13px] text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Back to dashboard
        </Link>

        {/* Header */}
        <header className="mt-6 border-b border-line pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Specialization</span>
            {stream?.name ? (
              <>
                <span className="text-xs text-faint" aria-hidden="true">
                  /
                </span>
                <Link to="/dashboard" className="text-[11px] font-medium text-muted transition-colors hover:text-forest">
                  {stream.name}
                </Link>
              </>
            ) : null}
          </div>
          <h1 className="mt-3 max-w-4xl text-balance font-display text-[2.4rem] font-semibold leading-[1.02] tracking-tight text-ink sm:text-[3.2rem]">
            {subStream?.name || 'Specialization'}
          </h1>
          {subStream?.description ? (
            <p className="mt-4 max-w-3xl text-pretty text-[0.98rem] leading-relaxed text-muted sm:text-base">
              {subStream.description}
            </p>
          ) : null}

          {subStream?.skills?.length > 0 ? (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {subStream.skills.map((skill) => (
                <Badge key={skill} tone="neutral">
                  {skill}
                </Badge>
              ))}
            </div>
          ) : null}

          <dl className="mt-7 grid gap-6 border-t border-line pt-6 sm:grid-cols-3">
            <div>
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                <Clock size={12} aria-hidden="true" /> Suggested pace
              </dt>
              <dd className="mt-1.5 font-display text-xl font-semibold text-ink">
                {subStream?.durationWeeks ? `${subStream.durationWeeks} weeks` : 'Self-paced'}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                <ListChecks size={12} aria-hidden="true" /> Helpful foundations
              </dt>
              <dd className="mt-2 flex flex-wrap gap-1.5">
                {prerequisites.map((item) => (
                  <span
                    key={item}
                    className="rounded-md border border-line bg-raised px-2 py-0.5 text-[11px] text-ink/80"
                  >
                    {item}
                  </span>
                ))}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
                <Award size={12} aria-hidden="true" /> What you leave with
              </dt>
              <dd className="mt-2 flex flex-wrap gap-1.5">
                {outcomes.map((item) => (
                  <span
                    key={item}
                    className="rounded-md border border-forest/15 bg-forest/[0.06] px-2 py-0.5 text-[11px] text-forest"
                  >
                    {item}
                  </span>
                ))}
              </dd>
            </div>
          </dl>
        </header>

        <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="min-w-0 space-y-14">
            {/* Courses */}
            <section aria-labelledby="learning-path-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Learning</p>
                  <h2
                    id="learning-path-heading"
                    className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                  >
                    Learning path
                  </h2>
                </div>
                <span className="text-xs text-faint">{courses.length} courses</span>
              </div>

              {courses.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={BookOpen}
                  title="No courses mapped yet"
                  description="Courses for this specialization have not been published yet. Check back soon."
                />
              ) : (
                <div className="mt-2 divide-y divide-line border-y border-line">
                  {courses.map((course) => {
                    const launchUrl = course.link || course.resourceLinks?.[0]?.url;
                    const progressPct = Math.round(Number(course.progress?.completionPercentage) || 0);
                    const learnPath = `/learn/${course._id}?stream=${encodeURIComponent(streamSlug)}&substream=${encodeURIComponent(subStreamSlug)}`;
                    const learnContext = {
                      streamName: stream?.name || '',
                      subDomainName: subStream?.name || '',
                      streamId: stream?._id || '',
                      returnTo: `/streams/${streamSlug}/substreams/${subStreamSlug}`,
                      returnLabel: subStream?.name ? `Back to ${subStream.name}` : 'Back to specialization',
                    };
                    const learnLabel = course.progress?.isCompleted
                      ? 'Review course'
                      : course.progress
                        ? 'Continue learning'
                        : 'Start learning';
                    return (
                      <article key={course._id} className="py-6">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {course.level ? <Badge tone="neutral">{course.level}</Badge> : null}
                          <Badge tone={course.type === 'Paid' ? 'warning' : 'success'}>{course.type || 'Free'}</Badge>
                          {course.type === 'Paid' && course.amount !== undefined && course.amount !== null ? (
                            <Badge tone="warning">
                              {course.amount} {course.currency || ''}
                            </Badge>
                          ) : null}
                          {course.isFeatured ? (
                            <Badge tone="accent" icon={Sparkles}>
                              Featured pick
                            </Badge>
                          ) : null}
                          {course.progress ? (
                            <Badge tone={course.progress.isCompleted ? 'success' : 'info'}>
                              {progressPct}% complete
                            </Badge>
                          ) : null}
                        </div>

                        <h3 className="mt-3 font-display text-xl font-semibold leading-snug text-ink">{course.title}</h3>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
                          {course.provider ? <span>{course.provider}</span> : null}
                          {(course.durationLabel || course.duration) ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{course.durationLabel || course.duration}</span>
                            </>
                          ) : null}
                          {course.skill ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{course.skill}</span>
                            </>
                          ) : null}
                        </p>
                        {course.description ? (
                          <p className="mt-2 max-w-3xl text-pretty text-[13px] leading-relaxed text-muted">
                            {course.description}
                          </p>
                        ) : null}

                        {course.progress ? (
                          <div className="mt-4 max-w-md">
                            <div className="mb-1.5 flex items-center justify-between text-[11px] text-faint">
                              <span>Your progress</span>
                              <span className="tabular text-ink/80">{progressPct}%</span>
                            </div>
                            <ProgressBar
                              value={progressPct}
                              tone={course.progress.isCompleted ? 'success' : 'accent'}
                              label={`${course.title} progress`}
                            />
                          </div>
                        ) : null}

                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                          <Button
                            as={Link}
                            to={learnPath}
                            state={{ course, context: learnContext }}
                            variant="primary"
                            size="sm"
                            icon={Play}
                          >
                            {learnLabel}
                          </Button>
                          {launchUrl ? (
                            <a
                              href={launchUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-forest underline-offset-4 hover:underline"
                            >
                              Open course page <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          ) : null}
                        </div>

                        {course.targetCompanies?.length > 0 ? (
                          <p className="mt-3 text-[11px] text-faint">
                            Companies asking for this: {course.targetCompanies.slice(0, 4).join(', ')}
                            {course.targetCompanies.length > 4 ? '…' : ''}
                          </p>
                        ) : null}

                        {course.resourceLinks?.length > 0 ? (
                          <div className="mt-4">
                            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                              <BookOpen size={12} aria-hidden="true" /> Course links
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {course.resourceLinks.map((res) => (
                                <li
                                  key={res._id || res.url || res.label}
                                  className="flex flex-col gap-1.5 border-l border-line pl-3 text-[13px] sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-ink/80">
                                    <Badge tone={res.type === 'Paid' ? 'warning' : 'success'}>{res.type || 'Free'}</Badge>
                                    {res.type === 'Paid' && res.amount !== undefined && res.amount !== null ? (
                                      <span className="text-[11px] font-medium text-brass">{res.amount}</span>
                                    ) : null}
                                    <span className="break-words">{res.label || res.provider || 'Resource'}</span>
                                  </div>
                                  {res.url ? (
                                    <a
                                      href={res.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-forest underline-offset-4 hover:underline"
                                    >
                                      Open <ExternalLink size={11} aria-hidden="true" />
                                    </a>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {course.videoLinks?.length > 0 ? (
                          <div className="mt-4">
                            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                              <Video size={12} aria-hidden="true" /> Helpful videos
                            </p>
                            <ul className="mt-2 space-y-1">
                              {course.videoLinks.map((video) => (
                                <li key={video._id || video.url || video.title}>
                                  <a
                                    href={video.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex items-center justify-between gap-3 rounded-md py-1 text-[13px] text-ink/80 transition-colors hover:text-forest"
                                  >
                                    <span className="min-w-0 break-words">{video.title}</span>
                                    <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {course.certifications?.length > 0 ? (
                          <div className="mt-4">
                            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">
                              <Award size={12} aria-hidden="true" /> Certificates
                            </p>
                            <ul className="mt-2 space-y-1.5">
                              {course.certifications.map((cert) => (
                                <li key={cert._id || cert.link || cert.name} className="text-[13px]">
                                  <a
                                    href={cert.link || undefined}
                                    target={cert.link ? '_blank' : undefined}
                                    rel={cert.link ? 'noreferrer' : undefined}
                                    className={cx(
                                      'flex flex-wrap items-center justify-between gap-2 rounded-md py-1',
                                      cert.link ? 'text-ink/80 transition-colors hover:text-forest' : 'text-muted'
                                    )}
                                  >
                                    <span className="min-w-0 break-words">
                                      {cert.name}
                                      {cert.issuer ? ` · ${cert.issuer}` : ''}
                                      {cert.level ? ` · ${cert.level}` : ''}
                                      {cert.fee ? ` · ${cert.fee}` : ''}
                                    </span>
                                    <span className="flex flex-wrap items-center gap-1.5">
                                      {cert.type ? (
                                        <Badge tone={cert.type === 'Paid' ? 'warning' : 'success'}>{cert.type}</Badge>
                                      ) : null}
                                      <Badge tone={cert.isVerified ? 'success' : 'neutral'}>
                                        {cert.isVerified ? 'Verified' : 'Unverified'}
                                      </Badge>
                                      {cert.link ? <ExternalLink size={12} aria-hidden="true" /> : null}
                                    </span>
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        <div className="mt-5 flex flex-wrap items-center gap-2.5">
                          {launchUrl ? (
                            <Button as="a" href={launchUrl} target="_blank" rel="noreferrer" icon={ExternalLink} size="sm">
                              Launch course
                            </Button>
                          ) : (
                            <span className="text-[11px] text-faint">Course link not listed</span>
                          )}
                          {course.role?._id || course.role ? (
                            <Button
                              as={Link}
                              to={`/role/${typeof course.role === 'object' ? course.role._id : course.role}`}
                              variant="secondary"
                              size="sm"
                            >
                              Track in roadmap
                            </Button>
                          ) : null}
                          {course.progress?.isCompleted ? (
                            <Badge tone="success" icon={CheckCircle2}>
                              Completed
                            </Badge>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Roles */}
            <section aria-labelledby="roles-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Directions</p>
                  <h2 id="roles-heading" className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink">
                    Roles inside this specialization
                  </h2>
                </div>
                <span className="text-xs text-faint">{roles.length} roles</span>
              </div>
              {roles.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Briefcase}
                  title="No roles published yet"
                  description="Role roadmaps for this specialization will appear here once they are added to the catalogue."
                />
              ) : (
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {roles.map((role) => (
                    <li key={role._id} className="grid gap-4 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold leading-snug text-ink">
                          <Link to={`/role/${role._id}`} className="transition-colors hover:text-forest">
                            {role.title}
                          </Link>
                        </h3>
                        {role.description ? (
                          <p className="mt-1.5 max-w-2xl text-pretty text-[13px] leading-relaxed text-muted">
                            {role.description}
                          </p>
                        ) : null}
                        {role.skills?.length > 0 ? (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {role.skills.slice(0, 5).map((skill) => (
                              <Badge key={skill} tone="neutral">
                                {skill}
                              </Badge>
                            ))}
                            {role.skills.length > 5 ? <Badge tone="neutral">+{role.skills.length - 5}</Badge> : null}
                          </div>
                        ) : null}
                      </div>
                      <Button
                        as={Link}
                        to={`/role/${role._id}`}
                        variant="ghost"
                        size="sm"
                        icon={ArrowRight}
                        className="self-start"
                      >
                        View roadmap
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Certifications */}
            <section aria-labelledby="certifications-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Credentials</p>
                  <h2
                    id="certifications-heading"
                    className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                  >
                    Certifications worth planning for
                  </h2>
                </div>
                <span className="text-xs text-faint">{certifications.length} listed</span>
              </div>
              {certifications.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Award}
                  title="No certifications listed yet"
                  description="Certifications mapped to this specialization will appear here once they are published."
                />
              ) : (
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {certifications.map((cert, index) => (
                    <li
                      key={cert._id || `${cert.name}-${cert.issuer}-${index}`}
                      className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-start"
                    >
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold leading-snug text-ink">{cert.name}</h3>
                        <p className="mt-1 text-[11px] text-faint">
                          {cert.issuer || 'Issuer not listed'}
                          {cert.level || cert.difficulty ? ` · ${cert.level || cert.difficulty}` : ''}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral">Exam fee: {cert.fee}</Badge>
                          <Badge tone={cert.verificationStatus === 'verified' ? 'success' : 'neutral'}>
                            {cert.verificationStatus === 'verified' ? 'Verified source' : 'Unverified listing'}
                          </Badge>
                        </div>
                      </div>
                      {cert.examUrl ? (
                        <a
                          href={cert.examUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-forest underline-offset-4 hover:underline"
                        >
                          View details <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Jobs */}
            <section aria-labelledby="jobs-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Opportunities</p>
                  <h2 id="jobs-heading" className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink">
                    Open roles in this field
                  </h2>
                </div>
                <span className="text-xs text-faint">{jobs.length} open</span>
              </div>
              {jobs.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Briefcase}
                  title="No open roles mapped yet"
                  description="When jobs are added for roles in this specialization, they will appear here."
                  action={
                    <Button as={Link} to="/search" variant="secondary" size="sm">
                      Search all jobs
                    </Button>
                  }
                />
              ) : (
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {jobs.map((job) => (
                    <li key={job._id} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
                      <div className="min-w-0">
                        {job.role?.title ? (
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-faint">{job.role.title}</p>
                        ) : null}
                        <h3 className="mt-1 text-[0.95rem] font-medium leading-snug text-ink">{job.title}</h3>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
                          <span>{job.company || 'Company not listed'}</span>
                          {job.location ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={11} aria-hidden="true" /> {job.location}
                              </span>
                            </>
                          ) : null}
                        </p>
                        {job.description ? (
                          <p className="mt-2 line-clamp-2 max-w-2xl text-pretty text-[13px] leading-relaxed text-muted">
                            {job.description}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                        <Badge tone="success" icon={TrendingUp}>
                          {salaryRangeLabel(job)}
                        </Badge>
                        {job.link ? (
                          <a
                            href={job.link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-forest underline-offset-4 hover:underline"
                          >
                            View role <ExternalLink size={11} aria-hidden="true" />
                          </a>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Sidebar */}
          <aside className="space-y-6">
            <div className="lg:sticky lg:top-24 lg:space-y-6">
              <div className="rounded-card border border-line bg-panel p-5 shadow-soft">
                <h2 className="font-display text-lg font-semibold text-ink">At a glance</h2>
                <dl className="mt-4 space-y-3 border-t border-line pt-4 text-[13px]">
                  {[
                    { label: 'Roles', value: roles.length },
                    { label: 'Courses', value: courses.length },
                    { label: 'Certifications', value: certifications.length },
                    { label: 'Open jobs', value: jobs.length },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-3">
                      <dt className="text-muted">{item.label}</dt>
                      <dd className="tabular font-medium text-ink">{item.value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-[11px] leading-relaxed text-faint">
                  Counts come from the live catalogue for this specialization.
                </p>
              </div>

              <div className="rounded-card border border-line bg-raised p-5">
                <h3 className="font-display text-base font-semibold text-ink">Where to go next</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  Open a role roadmap to track course progress, or compare this path with other specializations.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  <Button as={Link} to="/dashboard" variant="secondary" size="sm" icon={ArrowLeft}>
                    Back to dashboard
                  </Button>
                  <Button as={Link} to="/search" variant="ghost" size="sm" icon={ArrowRight} className="flex-row-reverse">
                    Search openings
                  </Button>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </PageTransition>
  );
};

export default SubStreamDetails;
