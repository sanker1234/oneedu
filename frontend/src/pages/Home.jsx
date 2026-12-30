import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  Check,
  Compass,
  Layers,
  MapPin,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import API from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { Button, Eyebrow } from '../components/ui';
import { cx } from '../lib/styles';

const HEADLINE = 'Turn your degree into a direction.';

const ease = [0.22, 1, 0.36, 1];

const Reveal = ({ children, delay = 0, className = '' }) => {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <div className={className}>{children}</div>;
  return (
    <Motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-70px' }}
      transition={{ duration: 0.65, delay, ease }}
      className={className}
    >
      {children}
    </Motion.div>
  );
};

const AnimatedHeadline = () => {
  const reduceMotion = useReducedMotion();
  const words = HEADLINE.split(' ');

  if (reduceMotion) {
    return (
      <h1 className="text-balance font-display text-[2.9rem] font-semibold leading-[0.98] tracking-tight text-ink sm:text-[4.2rem] xl:text-[4.9rem]">
        {HEADLINE}
      </h1>
    );
  }

  return (
    <Motion.h1
      aria-label={HEADLINE}
      initial="hidden"
      animate="visible"
      variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } } }}
      className="text-balance font-display text-[2.9rem] font-semibold leading-[0.98] tracking-tight text-ink sm:text-[4.2rem] xl:text-[4.9rem]"
    >
      {words.map((word, index) => (
        <Motion.span key={`${word}-${index}`} aria-hidden="true" className="inline-block overflow-hidden pb-[0.06em] align-bottom">
          <Motion.span
            className="inline-block"
            variants={{
              hidden: { y: '105%', opacity: 0 },
              visible: { y: '0%', opacity: 1, transition: { duration: 0.75, ease } },
            }}
          >
            {word}
            {index < words.length - 1 ? '\u00A0' : ''}
          </Motion.span>
        </Motion.span>
      ))}
    </Motion.h1>
  );
};

const BENEFITS = [
  {
    icon: Compass,
    title: 'A map, not a maze',
    copy: 'Start from your branch and move through specializations to concrete roles. Each step shows what comes next instead of leaving you to guess.',
  },
  {
    icon: Target,
    title: 'Learning with a target',
    copy: 'Every role carries its own skills, courses and certifications. You always know which resource closes which gap.',
  },
  {
    icon: Briefcase,
    title: 'Applications that stay organised',
    copy: 'Search real openings, check how your profile matches, apply, and keep every status change in one tracker.',
  },
];

const STEPS = [
  { title: 'Choose your branch', copy: 'Tell OneEdu where you are starting from. The catalogue narrows to the specializations inside your field.' },
  { title: 'Pick a specialization', copy: 'Compare focused paths and read the roles each one opens, with the skills and certifications they expect.' },
  { title: 'Build the skills', copy: 'Follow courses tied to your target role, record your level, and see completion accumulate as real progress.' },
  { title: 'Apply with a plan', copy: 'Match against live openings, apply from your workspace, and track every application through to an outcome.' },
];

const LEARNING_POINTS = [
  'Courses carry provider, difficulty, duration and the skills they cover.',
  'Skill levels move from beginner to intermediate to advanced as you record them.',
  'Completed courses stay attached to the role they support.',
];

const JOB_POINTS = [
  'Filter by role, location, employment type and salary when listed.',
  'See your profile match before spending time on an application.',
  'Track applied, interviewing, offered, rejected and withdrawn states.',
];

const Home = () => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [streams, setStreams] = useState([]);
  const [streamsLoading, setStreamsLoading] = useState(true);
  const [streamsUnavailable, setStreamsUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    const loadStreams = async () => {
      try {
        const { data } = await API.get('/user/streams');
        if (active) setStreams(Array.isArray(data?.data) ? data.data : []);
      } catch {
        if (active) setStreamsUnavailable(true);
      } finally {
        if (active) setStreamsLoading(false);
      }
    };
    void loadStreams();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!location.hash) return undefined;
    const timer = setTimeout(() => {
      const target = document.getElementById(location.hash.slice(1));
      target?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    }, 140);
    return () => clearTimeout(timer);
  }, [location.hash, reduceMotion]);

  const primaryTarget = user ? (user.role === 'admin' ? '/admin' : '/dashboard') : '/register';
  const primaryLabel = user ? (user.role === 'admin' ? 'Open admin console' : 'Open your dashboard') : 'Create your account';
  const secondaryTarget = user ? '/search' : '/#career-paths';
  const secondaryLabel = user ? 'Explore the catalogue' : 'Explore career paths';

  return (
    <div className="bg-canvas">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line/70">
        <div className="warm-haze pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[1.04fr_0.96fr] lg:gap-14 lg:pb-24 lg:pt-20">
          <div>
            <div className="inline-flex items-center gap-2.5 rounded-full border border-line bg-panel/80 px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-forest">
              <span className="h-1.5 w-1.5 rounded-full bg-ember" aria-hidden="true" />
              Career guidance, learning and hiring
            </div>

            <div className="mt-7">
              <AnimatedHeadline />
            </div>

            <p className="mt-6 max-w-xl text-pretty text-[1.02rem] leading-relaxed text-muted sm:text-lg">
              OneEdu connects your branch to specializations, roles, skills and real openings — so the path from
              classroom to career is something you can follow, not improvise.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button as={Link} to={primaryTarget} size="lg" icon={ArrowRight} className="flex-row-reverse">
                {primaryLabel}
              </Button>
              <Button as={Link} to={secondaryTarget} variant="secondary" size="lg">
                {secondaryLabel}
              </Button>
            </div>

            <ul className="mt-9 flex flex-col gap-2.5 text-sm text-muted sm:flex-row sm:flex-wrap sm:gap-x-6">
              {['Grounded in a real catalogue', 'Progress you record yourself', 'No invented numbers'].map((item) => (
                <li key={item} className="inline-flex items-center gap-2">
                  <Check size={14} className="text-forest" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative">
            <div className="relative overflow-hidden rounded-[1.6rem] border border-line bg-raised shadow-panel">
              <img
                src="https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=1100&q=80"
                alt="A young professional reviewing her career plan at a desk"
                className="photo-warm h-[26rem] w-full object-cover sm:h-[30rem] lg:h-[33rem]"
                loading="eager"
                decoding="async"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/75 via-ink/10 to-transparent p-6 pt-20">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cream/75">One workspace</p>
                <p className="mt-2 font-display text-2xl font-semibold leading-snug text-cream">
                  From first specialization to first offer.
                </p>
              </div>
            </div>

            <div className="absolute top-6 -left-4 hidden w-64 rounded-xl border border-line bg-panel p-4 shadow-lift sm:block lg:-left-8">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-forest/[0.08] text-forest">
                  <Layers size={15} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-faint">Catalogue</p>
                  <p className="truncate text-[13px] font-medium text-ink">
                    {streamsLoading
                      ? 'Loading branches…'
                      : streams.length > 0
                        ? `${streams.length} branches published`
                        : 'Published branches appear here'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section id="benefits" className="scroll-mt-20 border-b border-line/70 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal className="grid gap-6 md:grid-cols-[0.9fr_1.1fr] md:items-end">
            <div>
              <Eyebrow>Why OneEdu</Eyebrow>
              <h2 className="mt-4 text-balance font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.9rem]">
                Everything between a career idea and an application.
              </h2>
            </div>
            <p className="max-w-xl text-pretty text-base leading-relaxed text-muted md:justify-self-end">
              Most tools give you a list. OneEdu gives you a sequence: the branch you are in, the role you are aiming
              for, the skills that close the gap, and the openings that follow.
            </p>
          </Reveal>

          <div className="mt-14 grid gap-10 border-t border-line/80 pt-10 md:grid-cols-3 md:gap-12">
            {BENEFITS.map(({ icon: Icon, title, copy }, index) => (
              <Reveal key={title} delay={index * 0.08}>
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-forest/15 bg-forest/[0.06] text-forest">
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <span className="font-display text-lg text-line">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="mt-5 font-display text-[1.45rem] font-semibold leading-snug text-ink">{title}</h3>
                <p className="mt-3 text-[0.95rem] leading-relaxed text-muted">{copy}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 border-b border-line/70 bg-panel/50 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal className="max-w-2xl">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.9rem]">
              Four steps, one continuous plan.
            </h2>
            <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
              Each step uses the same catalogue, so nothing you choose is disconnected from what you study or apply
              for.
            </p>
          </Reveal>

          <ol className="mt-14 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <Reveal delay={index * 0.07} className="relative border-t-2 border-forest/20 pt-6">
                  <span className="absolute -top-[7px] left-0 h-1.5 w-1.5 rounded-full bg-ember" aria-hidden="true" />
                  <span className="font-display text-sm font-semibold text-forest">Step {index + 1}</span>
                  <h3 className="mt-3 font-display text-[1.35rem] font-semibold leading-snug text-ink">{step.title}</h3>
                  <p className="mt-2.5 text-[0.92rem] leading-relaxed text-muted">{step.copy}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Career paths */}
      <section id="career-paths" className="scroll-mt-20 border-b border-line/70 py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-[0.92fr_1.08fr] lg:gap-16">
          <Reveal>
            <Eyebrow>Career paths</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.9rem]">
              Paths that lead to real work.
            </h2>
            <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
              The catalogue mirrors how careers actually branch: a field leads to specializations, each specialization
              holds concrete roles, and every role connects to the courses and openings around it.
            </p>

            <div className="mt-8 overflow-hidden rounded-[1.4rem] border border-line bg-raised">
              <img
                src="https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1000&q=80"
                alt="Planning a career path with notes and a laptop"
                className="photo-warm h-64 w-full object-cover sm:h-72"
                loading="lazy"
                decoding="async"
              />
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <Button as={Link} to={primaryTarget} icon={ArrowRight} className="flex-row-reverse">
                {user ? primaryLabel : 'Choose your branch'}
              </Button>
              {!user ? (
                <Button as={Link} to="/login" variant="secondary">
                  Log in
                </Button>
              ) : null}
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <div className="rounded-[1.4rem] border border-line bg-panel p-6 shadow-soft sm:p-8">
              <div className="flex items-baseline justify-between gap-4 border-b border-line pb-5">
                <h3 className="font-display text-xl font-semibold text-ink">Branches in the catalogue</h3>
                <span className="text-xs text-faint">Live catalogue</span>
              </div>

              {streamsLoading ? (
                <div className="mt-5 space-y-4" aria-label="Loading branches">
                  {[0, 1, 2, 3].map((item) => (
                    <div key={item} className="space-y-2">
                      <div className="skeleton h-4 w-2/3" />
                      <div className="skeleton h-3 w-1/3" />
                    </div>
                  ))}
                </div>
              ) : streams.length > 0 ? (
                <ul className="mt-2 divide-y divide-line/80">
                  {streams.map((stream, index) => (
                    <li key={stream._id}>
                      <Link
                        to={user ? '/search' : '/register'}
                        className="group flex items-center gap-4 py-4 transition-colors"
                      >
                        <span className="font-display text-sm text-faint">{String(index + 1).padStart(2, '0')}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.98rem] font-medium leading-snug text-ink group-hover:text-forest">
                            {stream.name}
                          </span>
                          <span className="mt-0.5 block text-xs text-muted">
                            {stream.subDomains?.length || 0}{' '}
                            {stream.subDomains?.length === 1 ? 'specialization' : 'specializations'}
                          </span>
                        </span>
                        <ArrowUpRight
                          size={16}
                          className="shrink-0 text-faint transition-colors group-hover:text-forest"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-5 text-sm leading-relaxed text-muted">
                  {streamsUnavailable
                    ? 'The catalogue is temporarily unavailable. Sign in to browse branches, specializations and roles.'
                    : 'Branches will appear here once they are published in the catalogue.'}
                </p>
              )}

              <p className="mt-5 border-t border-line pt-5 text-xs leading-relaxed text-faint">
                Branch → specialization → role → skills → courses → openings.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Learning and skills */}
      <section id="learning" className="scroll-mt-20 border-b border-line/70 bg-panel/50 py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:gap-16">
          <Reveal className="order-2 lg:order-1">
            <Eyebrow>Learning and skills</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.9rem]">
              Study what the role actually asks for.
            </h2>
            <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
              Instead of a generic course list, OneEdu shows the learning attached to your target role — with the
              details you need to judge whether a resource is worth your time.
            </p>
            <ul className="mt-8 space-y-4">
              {LEARNING_POINTS.map((point) => (
                <li key={point} className="flex gap-3">
                  <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest/[0.08] text-forest">
                    <Check size={12} aria-hidden="true" />
                  </span>
                  <span className="text-[0.95rem] leading-relaxed text-ink/80">{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-5 text-sm text-muted">
              <span className="inline-flex items-center gap-2">
                <BookOpen size={16} className="text-forest" aria-hidden="true" /> Available, started and completed
              </span>
              <span className="inline-flex items-center gap-2">
                <Target size={16} className="text-forest" aria-hidden="true" /> Beginner to advanced
              </span>
            </div>
          </Reveal>

          <Reveal delay={0.08} className="order-1 lg:order-2">
            <div className="relative overflow-hidden rounded-[1.6rem] border border-line bg-raised shadow-panel">
              <img
                src="https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1100&q=80"
                alt="Students working through course material together"
                className="photo-warm h-[24rem] w-full object-cover sm:h-[28rem]"
                loading="lazy"
                decoding="async"
              />
            </div>
          </Reveal>
        </div>
      </section>

      {/* Jobs */}
      <section id="jobs" className="scroll-mt-20 border-b border-line/70 py-20 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:gap-16">
          <Reveal>
            <div className="relative overflow-hidden rounded-[1.6rem] border border-line bg-raised shadow-panel">
              <img
                src="https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1100&q=80"
                alt="A desk with a laptop, notebook and coffee while searching for roles"
                className="photo-warm h-[24rem] w-full object-cover sm:h-[28rem]"
                loading="lazy"
                decoding="async"
              />
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <Eyebrow>Jobs and applications</Eyebrow>
            <h2 className="mt-4 text-balance font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.9rem]">
              Search with context. Apply with a record.
            </h2>
            <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
              Openings are tied to the roles in your catalogue, so a search result is never a random listing. When you
              apply, the application becomes part of your workspace.
            </p>
            <ul className="mt-8 space-y-4">
              {JOB_POINTS.map((point) => (
                <li key={point} className="flex gap-3">
                  <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-forest/[0.08] text-forest">
                    <Check size={12} aria-hidden="true" />
                  </span>
                  <span className="text-[0.95rem] leading-relaxed text-ink/80">{point}</span>
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap gap-2">
              {[
                { label: 'Applied', tone: 'border-dust/25 bg-dust/[0.07] text-dust' },
                { label: 'Interviewing', tone: 'border-brass/30 bg-brass/[0.08] text-brass' },
                { label: 'Offered', tone: 'border-forest/20 bg-forest/[0.07] text-forest' },
                { label: 'Withdrawn', tone: 'border-line bg-raised text-muted' },
              ].map((status) => (
                <span key={status.label} className={cx('rounded-md border px-2.5 py-1 text-[11px] font-medium', status.tone)}>
                  {status.label}
                </span>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Product preview */}
      <section id="preview" className="scroll-mt-20 border-b border-line/70 bg-panel/50 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <Eyebrow>Inside the product</Eyebrow>
              <h2 className="mt-4 text-balance font-display text-[2.1rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.9rem]">
                The actual workspace, not a concept.
              </h2>
              <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
                Screenshots from the running OneEdu application, populated with the real catalogue.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 self-start rounded-full border border-line bg-panel px-3 py-1.5 text-[11px] font-medium text-muted">
              <Sparkles size={13} className="text-ember" aria-hidden="true" /> Live product
            </span>
          </Reveal>

          <div className="mt-12 grid gap-8 lg:grid-cols-[1.25fr_0.75fr]">
            <Reveal>
              <figure className="overflow-hidden rounded-[1.4rem] border border-line bg-panel shadow-panel">
                <img
                  src="/previews/dashboard.jpg"
                  alt="OneEdu student dashboard showing the selected branch and specialization cards"
                  className="w-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
                <figcaption className="border-t border-line px-5 py-3.5 text-xs text-muted">
                  Student dashboard · branch, specializations and activity
                </figcaption>
              </figure>
            </Reveal>

            <div className="grid gap-8">
              <Reveal delay={0.08}>
                <figure className="overflow-hidden rounded-[1.4rem] border border-line bg-panel shadow-panel">
                  <img
                    src="/previews/catalogue.jpg"
                    alt="OneEdu search results showing roles, courses and jobs from the catalogue"
                    className="w-full object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                  <figcaption className="border-t border-line px-5 py-3.5 text-xs text-muted">
                    Catalogue search · roles, courses and openings
                  </figcaption>
                </figure>
              </Reveal>
              <Reveal delay={0.14}>
                <figure className="overflow-hidden rounded-[1.4rem] border border-line bg-panel shadow-panel">
                  <img
                    src="/previews/role.jpg"
                    alt="OneEdu role detail page showing required skills, courses and related jobs"
                    className="w-full object-cover"
                    loading="lazy"
                    decoding="async"
                  />
                  <figcaption className="border-t border-line px-5 py-3.5 text-xs text-muted">
                    Role detail · skills, learning and opportunities
                  </figcaption>
                </figure>
              </Reveal>
            </div>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="relative overflow-hidden bg-forest py-20 text-cream sm:py-24">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.13]"
          aria-hidden="true"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(248,245,237,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(248,245,237,0.5) 1px, transparent 1px)',
            backgroundSize: '72px 72px',
            maskImage: 'radial-gradient(ellipse 70% 80% at 50% 50%, black 20%, transparent 100%)',
          }}
        />
        <Reveal className="relative mx-auto max-w-4xl px-5 text-center sm:px-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cream/60">Start here</p>
          <h2 className="mt-5 text-balance font-display text-[2.4rem] font-semibold leading-[1.04] tracking-tight text-cream sm:text-[3.4rem]">
            Your next step deserves a plan.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-base leading-relaxed text-cream/70">
            Create an account, choose your branch, and turn the catalogue into a path you can actually follow.
          </p>
          <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <Button as={Link} to={primaryTarget} size="lg" variant="accent" icon={ArrowRight} className="flex-row-reverse">
              {primaryLabel}
            </Button>
            {!user ? (
              <Button
                as={Link}
                to="/login"
                size="lg"
                className="border border-cream/30 bg-transparent text-cream hover:bg-cream/10"
              >
                I already have an account
              </Button>
            ) : (
              <Button
                as={Link}
                to="/search"
                size="lg"
                className="border border-cream/30 bg-transparent text-cream hover:bg-cream/10"
              >
                Browse opportunities
              </Button>
            )}
          </div>
          {loading ? <p className="mt-4 text-xs text-cream/50">Checking your session…</p> : null}
        </Reveal>
      </section>

      {/* Small closing strip */}
      <section className="border-t border-line/70 py-10">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <div className="flex items-center gap-3 text-sm text-muted">
            <Search size={16} className="text-forest" aria-hidden="true" />
            Search roles, courses and jobs from one catalogue.
          </div>
          <div className="flex items-center gap-3 text-sm text-muted">
            <MapPin size={16} className="text-forest" aria-hidden="true" />
            Local development environment · MongoDB catalogue
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
