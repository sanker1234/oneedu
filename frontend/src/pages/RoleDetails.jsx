import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookCheck,
  Briefcase,
  CheckCircle2,
  Circle,
  DollarSign,
  ExternalLink,
  Play,
  Target,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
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
import { cx, friendlyError } from '../lib/styles';
import { salaryRangeLabel } from './searchResultUtils';

const RoleSkeleton = () => (
  <div className="space-y-8" aria-label="Loading role roadmap">
    <Skeleton className="h-4 w-36" />
    <div className="space-y-3 border-b border-line pb-8">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
    <div className="grid gap-10 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-4">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-card" />
    </div>
  </div>
);

const CourseRow = ({ course, progress, updating, onProgress, roleId, learnContext }) => {
  const completionPct = Math.round(Number(progress?.completionPercentage) || 0);
  const isCompleted = Boolean(progress?.isCompleted);
  const busy = Boolean(updating);
  const learnLabel = isCompleted
    ? 'Review course'
    : progress
      ? 'Continue learning'
      : 'Start learning';
  const learnPath = roleId
    ? `/learn/${course._id}?role=${encodeURIComponent(roleId)}`
    : `/learn/${course._id}`;

  return (
    <li className="grid gap-5 py-6 sm:grid-cols-[1fr_15rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-display text-lg font-semibold leading-snug text-ink">
            {course.link ? (
              <a
                href={course.link}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-forest"
              >
                {course.title}
              </a>
            ) : (
              course.title
            )}
          </h4>
          <Badge tone={course.type === 'Paid' ? 'warning' : 'success'}>
            {course.type === 'Paid' ? 'Paid' : 'Free'}
          </Badge>
          {course.skill ? <Badge tone="neutral">{course.skill}</Badge> : null}
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-faint">
          <span>{course.provider || 'Provider not listed'}</span>
          <span aria-hidden="true">·</span>
          <span>{course.duration || 'Self-paced'}</span>
          {course.type === 'Paid' && course.amount !== undefined && course.amount !== null ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5 font-medium text-brass">
                <DollarSign size={10} aria-hidden="true" />
                {course.amount}
              </span>
            </>
          ) : null}
        </p>
        {course.description ? (
          <p className="mt-2 max-w-2xl text-pretty text-[13px] leading-relaxed text-muted">{course.description}</p>
        ) : null}

        {(course.certifications?.length > 0 || course.targetCompanies?.length > 0) ? (
          <div className="mt-3 space-y-2">
            {course.certifications?.length > 0 ? (
              <p className="text-[11px] leading-relaxed text-faint">
                Certifications:{' '}
                {course.certifications
                  .map((cert) => [cert.name, cert.issuer].filter(Boolean).join(' · '))
                  .join('; ')}
              </p>
            ) : null}
            {course.targetCompanies?.length > 0 ? (
              <p className="text-[11px] leading-relaxed text-faint">
                Companies asking for this: {course.targetCompanies.join(', ')}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            as={Link}
            to={learnPath}
            state={learnContext ? { course, context: learnContext } : { course }}
            variant="primary"
            size="sm"
            icon={Play}
          >
            {learnLabel}
          </Button>
          {course.link ? (
            <a
              href={course.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-forest underline-offset-4 hover:underline"
            >
              Open course <ExternalLink size={11} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>

      <div className="sm:border-l sm:border-line sm:pl-5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">Progress</span>
          <span className={cx('tabular text-sm font-medium', isCompleted ? 'text-forest' : 'text-ink')}>
            {completionPct}%
          </span>
        </div>
        <ProgressBar
          value={completionPct}
          tone={isCompleted ? 'success' : 'accent'}
          className="mt-2"
          label={`${course.title} progress`}
        />

        <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label={`Set progress for ${course.title}`}>
          {[25, 50, 75, 100].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => onProgress(course, pct, pct === 100)}
              disabled={busy}
              aria-pressed={completionPct === pct}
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
          loading={busy}
          icon={isCompleted ? CheckCircle2 : Circle}
          onClick={() => onProgress(course, isCompleted ? 0 : 100, !isCompleted)}
          disabled={busy}
          className="mt-2.5 w-full"
        >
          {isCompleted ? 'Mark incomplete' : 'Mark complete'}
        </Button>
      </div>
    </li>
  );
};

const RoleDetails = () => {
  const { id } = useParams();
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingCourse, setUpdatingCourse] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);
  const roleStreamId = role?.subDomain?.stream
    ? (typeof role.subDomain.stream === 'object' ? role.subDomain.stream._id : role.subDomain.stream)
    : '';

  useDeclareActiveStream(roleStreamId);

  const fetchRole = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await API.get(`/user/role-details/${id}`);
      setRole(data?.data || null);
    } catch (err) {
      setError(friendlyError(err, 'Unable to load this role roadmap.'));
      setRole(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchRole();
  }, [fetchRole]);

  const handleCourseProgress = async (course, completionPercentage, isCompleted) => {
    setUpdatingCourse(course._id);
    setStatusMessage(null);
    try {
      const { data: progressData } = await API.post('/user/course-progress', {
        courseId: course._id,
        completionPercentage,
        isCompleted,
      });
      if (progressData?.data) updateUser(progressData.data);

      // Refresh role details so course-level progress reflects the saved value.
      try {
        const { data } = await API.get(`/user/role-details/${id}`);
        setRole(data?.data || null);
      } catch {
        // The progress itself saved; surface a softer warning below via status message.
      }

      setStatusMessage({
        type: 'success',
        text: isCompleted
          ? `Marked “${course.title}” as completed.`
          : `Saved ${completionPercentage}% progress for “${course.title}”.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: friendlyError(err, 'Failed to update course progress. Please try again.'),
      });
    } finally {
      setUpdatingCourse(null);
    }
  };

  const getCourseProgress = (courseId) => {
    const progress = user?.courseProgress?.find((item) => {
      const progressCourseId = typeof item.course === 'object' ? item.course?._id : item.course;
      return progressCourseId?.toString() === courseId?.toString();
    });
    return progress || { completionPercentage: 0, isCompleted: false };
  };

  if (loading && !role) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <RoleSkeleton />
        </div>
      </PageTransition>
    );
  }

  if (error || !role) {
    return (
      <PageTransition>
        <div className="mx-auto max-w-3xl space-y-5 px-4 py-10 sm:px-6">
          <ErrorState
            title="Role roadmap unavailable"
            message={error || 'This role could not be found or is no longer active.'}
            onRetry={() => void fetchRole()}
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

  const skills = role.skills || [];
  const courses = role.courses || [];
  const uncategorized = courses.filter((course) => !skills.includes(course.skill));
  const totalProgress = user?.courseProgress?.length
    ? Math.round(
        user.courseProgress.reduce((sum, item) => sum + (Number(item.completionPercentage) || 0), 0) /
          user.courseProgress.length
      )
    : 0;
  const completedCourses = user?.courseProgress?.filter((item) => item.isCompleted).length || 0;
  const jobs = role.jobs || [];
  const certifications = role.certifications || [];
  const completedRoleCourses = courses.filter((course) => getCourseProgress(course._id).isCompleted).length;

  const renderCourse = (course) => {
    const progress = course.progress || getCourseProgress(course._id);
    return (
      <CourseRow
        key={course._id}
        course={course}
        progress={progress}
        updating={updatingCourse === course._id}
        onProgress={handleCourseProgress}
        roleId={id}
        learnContext={{
          roleId: id,
          roleTitle: role.title || '',
          subDomainName: role.subDomain?.name || '',
          streamId: roleStreamId,
          returnTo: `/role/${id}`,
          returnLabel: role.title ? `Back to ${role.title}` : 'Back to career roadmap',
        }}
      />
    );
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-[13px] text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft size={15} aria-hidden="true" /> Back to previous page
        </button>

        {/* Role header */}
        <header className="mt-6 border-b border-line pb-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Career role</span>
            {role.subDomain?.name ? (
              <>
                <span className="text-xs text-faint" aria-hidden="true">
                  /
                </span>
                <span className="text-[11px] font-medium text-muted">{role.subDomain.name}</span>
              </>
            ) : null}
          </div>
          <h1 className="mt-3 max-w-4xl text-balance font-display text-[2.4rem] font-semibold leading-[1.02] tracking-tight text-ink sm:text-[3.2rem]">
            {role.title}
          </h1>
          {role.description ? (
            <p className="mt-4 max-w-3xl text-pretty text-[0.98rem] leading-relaxed text-muted sm:text-base">
              {role.description}
            </p>
          ) : null}
          {skills.length > 0 ? (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {skills.map((skill) => (
                <Badge key={skill} tone="neutral">
                  {skill}
                </Badge>
              ))}
            </div>
          ) : null}

          <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-6 sm:grid-cols-4">
            {[
              { label: 'Required skills', value: skills.length },
              { label: 'Mapped courses', value: courses.length },
              { label: 'Certifications', value: certifications.length },
              { label: 'Related jobs', value: jobs.length },
            ].map((fact) => (
              <div key={fact.label}>
                <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">{fact.label}</dt>
                <dd className="mt-1.5 font-display text-2xl font-semibold leading-none text-ink tabular">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </header>

        {statusMessage ? (
          <Alert tone={statusMessage.type} onDismiss={() => setStatusMessage(null)} className="mt-6">
            {statusMessage.text}
          </Alert>
        ) : null}

        <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-14">
            {/* Required skills */}
            <section aria-labelledby="skills-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">What the role expects</p>
                  <h2
                    id="skills-heading"
                    className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                  >
                    Required skills
                  </h2>
                </div>
                <span className="text-xs text-faint">{skills.length} total</span>
              </div>

              {skills.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Target}
                  title="No skills listed"
                  description="This role has no skills mapped in the catalogue yet."
                />
              ) : (
                <ol className="mt-5 divide-y divide-line border-y border-line">
                  {skills.map((skill, index) => {
                    const skillCourses = courses.filter((course) => course.skill === skill);
                    return (
                      <li key={skill} className="flex items-baseline gap-4 py-4">
                        <span className="w-6 shrink-0 font-display text-sm text-faint tabular">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1 text-[0.95rem] font-medium text-ink">{skill}</span>
                        <span className="shrink-0 text-[11px] text-faint">
                          {skillCourses.length} {skillCourses.length === 1 ? 'course' : 'courses'}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {/* Learning roadmap */}
            <section aria-labelledby="learning-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Learning</p>
                  <h2
                    id="learning-heading"
                    className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                  >
                    Courses for this role
                  </h2>
                </div>
                <span className="text-xs text-faint">
                  {completedRoleCourses} of {courses.length} completed
                </span>
              </div>

              {courses.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={BookCheck}
                  title="No courses mapped yet"
                  description="Courses for this role have not been added to the catalogue yet."
                />
              ) : (
                <div className="mt-5 space-y-10">
                  {skills.map((skill) => {
                    const skillCourses = courses.filter((course) => course.skill === skill);
                    if (skillCourses.length === 0) return null;
                    return (
                      <div key={skill}>
                        <div className="flex items-center gap-3">
                          <span className="h-4 w-1 rounded-full bg-ember" aria-hidden="true" />
                          <h3 className="font-display text-xl font-semibold leading-snug text-ink">{skill}</h3>
                          <span className="text-[11px] text-faint">{skillCourses.length} courses</span>
                        </div>
                        <ul className="mt-2 divide-y divide-line border-b border-line">
                          {skillCourses.map((course) => renderCourse(course))}
                        </ul>
                      </div>
                    );
                  })}

                  {uncategorized.length > 0 ? (
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="h-4 w-1 rounded-full bg-brass-400" aria-hidden="true" />
                        <h3 className="font-display text-xl font-semibold leading-snug text-ink">Supplementary learning</h3>
                        <span className="text-[11px] text-faint">{uncategorized.length} courses</span>
                      </div>
                      <ul className="mt-2 divide-y divide-line border-b border-line">
                        {uncategorized.map((course) => renderCourse(course))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}

              {skills.map((skill) => {
                const skillCourses = courses.filter((course) => course.skill === skill);
                if (skillCourses.length > 0) return null;
                return (
                  <p key={skill} className="mt-3 text-xs text-faint">
                    No courses are mapped to {skill} yet.
                  </p>
                );
              })}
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
                    Certifications
                  </h2>
                </div>
                <Award size={18} className="text-brass" aria-hidden="true" />
              </div>

              {certifications.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Award}
                  title="No certifications listed"
                  description="No certifications are attached to this role in the catalogue."
                />
              ) : (
                <ul className="mt-5 divide-y divide-line border-y border-line">
                  {certifications.map((certification) => {
                    const certUrl = certification.officialUrl || certification.examUrl;
                    return (
                      <li key={certification._id} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
                        <div className="min-w-0">
                          <h3 className="font-display text-lg font-semibold leading-snug text-ink">
                            {certification.name}
                          </h3>
                          <p className="mt-1 text-[11px] text-faint">
                            {certification.issuer || 'Issuer not listed'}
                            {certification.difficulty ? ` · ${certification.difficulty}` : ''}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Badge
                              tone={certification.verificationStatus === 'verified' ? 'success' : 'neutral'}
                            >
                              {certification.verificationStatus === 'verified' ? 'Verified source' : 'Unverified listing'}
                            </Badge>
                            {certification.amount != null ? (
                              <Badge tone="warning">
                                {certification.amount} {certification.currency || ''}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                        {certUrl ? (
                          <a
                            href={certUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-forest underline-offset-4 hover:underline"
                          >
                            Credential details <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Related jobs */}
            <section aria-labelledby="jobs-heading">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-forest">Opportunities</p>
                  <h2
                    id="jobs-heading"
                    className="mt-1.5 font-display text-[1.7rem] font-semibold tracking-tight text-ink"
                  >
                    Related jobs
                  </h2>
                </div>
                <Briefcase size={18} className="text-forest" aria-hidden="true" />
              </div>

              {jobs.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Briefcase}
                  title="No related jobs right now"
                  description="No open jobs are linked to this role in the catalogue. New openings appear here automatically."
                  action={
                    <Button as={Link} to="/search" variant="secondary" size="sm" icon={ArrowRight}>
                      Search all opportunities
                    </Button>
                  }
                />
              ) : (
                <>
                  <ul className="mt-5 divide-y divide-line border-y border-line">
                    {jobs.map((job) => (
                      <li key={job._id || `${job.company}-${job.title}`} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-start">
                        <div className="min-w-0">
                          <h3 className="text-[0.95rem] font-medium leading-snug text-ink">{job.title || job.company}</h3>
                          <p className="mt-0.5 text-[11px] text-faint">
                            {[job.company, job.location].filter(Boolean).join(' · ') || 'Company not listed'}
                          </p>
                          <div className="mt-2">
                            <Badge tone="success">{salaryRangeLabel(job)}</Badge>
                          </div>
                        </div>
                        {job.link ? (
                          <a
                            href={job.link}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 self-start text-xs font-medium text-forest underline-offset-4 hover:underline"
                          >
                            View listing <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <Button as={Link} to="/search" variant="secondary" size="sm" className="mt-5" icon={Briefcase}>
                    Search all opportunities
                  </Button>
                </>
              )}
            </section>
          </div>

          {/* Sidebar */}
          <aside className="space-y-6">
            <div className="lg:sticky lg:top-24 lg:space-y-6">
              <div className="rounded-card border border-line bg-panel p-5 shadow-soft">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-semibold text-ink">Your progress</h2>
                  <Target size={16} className="text-forest" aria-hidden="true" />
                </div>
                <div className="mt-4">
                  <div className="flex items-end justify-between gap-3">
                    <span className="text-xs text-muted">Across all started courses</span>
                    <span className="tabular font-display text-2xl font-semibold leading-none text-forest">
                      {totalProgress}%
                    </span>
                  </div>
                  <ProgressBar value={totalProgress} className="mt-3" label="Overall course completion" />
                </div>
                <dl className="mt-5 space-y-2.5 border-t border-line pt-4 text-[13px]">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Completed courses</dt>
                    <dd className="tabular font-medium text-ink">{completedCourses}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Courses in this role</dt>
                    <dd className="tabular font-medium text-ink">{courses.length}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-muted">Skills required</dt>
                    <dd className="tabular font-medium text-ink">{skills.length}</dd>
                  </div>
                </dl>
                <p className="mt-4 text-[11px] leading-relaxed text-faint">
                  Progress changes save immediately. Use a percentage button or mark the course complete.
                </p>
              </div>

              <div className="rounded-card border border-line bg-raised p-5">
                <h3 className="font-display text-base font-semibold text-ink">Next in this role</h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  Move to your profile to add skill levels, or open the catalogue to compare other roles.
                </p>
                <div className="mt-4 flex flex-col gap-2">
                  <Button as={Link} to="/profile?tab=profile" variant="secondary" size="sm" icon={Target}>
                    Update skills
                  </Button>
                  <Button as={Link} to="/search" variant="ghost" size="sm" icon={ArrowRight} className="flex-row-reverse">
                    Explore catalogue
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

export default RoleDetails;
