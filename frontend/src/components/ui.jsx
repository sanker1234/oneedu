import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  badgeStyles,
  buttonStyles,
  cardClass,
  cx,
  initialsOf,
  inputClass,
  inputErrorClass,
  interactiveCardClass,
  selectClass,
} from '../lib/styles';

const describedByFor = (error, id, existing) =>
  [error && id ? `${id}-error` : null, existing].filter(Boolean).join(' ') || undefined;

export const Avatar = ({ name = '', src = '', size = 'md', className = '' }) => {
  const [failed, setFailed] = useState(false);
  const usableSrc = src && !src.includes('dicebear.com') && !failed ? src : '';
  const sizes = {
    sm: 'h-8 w-8 text-xs',
    md: 'h-10 w-10 text-xs',
    lg: 'h-16 w-16 text-lg',
    xl: 'h-24 w-24 text-2xl',
  };
  if (usableSrc) {
    return (
      <img
        src={usableSrc}
        alt={name ? `${name}'s avatar` : 'User avatar'}
        onError={() => setFailed(true)}
        className={cx('shrink-0 rounded-full border border-line object-cover', sizes[size] || sizes.md, className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-initials={initialsOf(name)}
      className={cx(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full border border-forest/15 bg-forest/[0.08] font-sans font-semibold text-forest before:content-[attr(data-initials)]',
        sizes[size] || sizes.md,
        className
      )}
    />
  );
};

export const Brand = ({ className = '', to = '/', onClick, showWordmark = true }) => (
  <Link
    to={to}
    onClick={onClick}
    className={cx('group inline-flex items-center gap-2.5 rounded-control', className)}
    aria-label="OneEdu home"
  >
    <svg viewBox="0 0 32 32" className="h-9 w-9 shrink-0 text-forest" aria-hidden="true">
      <rect x="0.75" y="0.75" width="30.5" height="30.5" rx="9" fill="currentColor" />
      <path
        d="M9.5 22.5V13.4L16 9l6.5 4.4v9.1"
        className="stroke-canvas"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M12.8 22.5v-5.6L16 14.7l3.2 2.2v5.6"
        className="stroke-canvas"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        opacity="0.75"
      />
      <circle cx="22.6" cy="9.6" r="2" className="fill-ember" />
    </svg>
    {showWordmark ? (
      <span className="font-display text-[1.45rem] font-semibold leading-none tracking-tight text-ink">
        One<span className="text-forest">Edu</span>
      </span>
    ) : null}
  </Link>
);

export const Button = ({
  as: Comp = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  children,
  className = '',
  disabled,
  type,
  ...props
}) => {
  const isNative = Comp === 'button';
  const iconSize = size === 'sm' ? 14 : 16;
  return (
    <Comp
      type={isNative ? type || 'button' : undefined}
      disabled={isNative ? disabled || loading : undefined}
      aria-busy={loading || undefined}
      className={cx(buttonStyles({ variant, size }), className)}
      {...props}
    >
      {loading ? (
        <Loader2 size={iconSize} className="animate-spin" aria-hidden="true" />
      ) : Icon ? (
        <Icon size={iconSize} aria-hidden="true" />
      ) : null}
      {children}
    </Comp>
  );
};

export const Card = ({
  as: Comp = 'div',
  className = '',
  variant = 'default',
  hover = false,
  interactive = false,
  children,
  ...props
}) => {
  const variantClasses = {
    default: cardClass,
    highlight: 'rounded-card border border-forest/25 bg-panel shadow-soft ring-1 ring-forest/[0.06]',
    compact: 'rounded-card border border-line/80 bg-panel',
  };
  const isInteractive = Boolean(hover || interactive);
  const Tag = Comp;
  return (
    <Tag
      className={cx(variantClasses[variant] || variantClasses.default, isInteractive && interactiveCardClass, className)}
      {...props}
    >
      {children}
    </Tag>
  );
};

export const Badge = ({ tone = 'neutral', icon: Icon, children, className = '' }) => (
  <span className={cx(badgeStyles(tone), className)}>
    {Icon ? <Icon size={12} aria-hidden="true" /> : null}
    {children}
  </span>
);

export const Field = ({
  label,
  htmlFor,
  error,
  hint,
  optional = false,
  required = false,
  children,
  className = '',
}) => (
  <div className={cx('space-y-2', className)}>
    {label ? (
      <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-3 text-sm font-medium text-ink">
        <span>
          {label}
          {required ? (
            <>
              <span aria-hidden="true" className="ml-0.5 text-clay">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </>
          ) : null}
        </span>
        {optional ? <span className="text-xs font-normal text-tertiary">Optional</span> : null}
      </label>
    ) : null}
    {children}
    {error ? (
      <p id={htmlFor ? `${htmlFor}-error` : undefined} role="alert" className="text-xs leading-relaxed text-clay">
        {error}
      </p>
    ) : hint ? (
      <p id={htmlFor ? `${htmlFor}-hint` : undefined} className="text-xs leading-relaxed text-tertiary">
        {hint}
      </p>
    ) : null}
  </div>
);

export const Input = ({ className = '', error, ...props }) => (
  <input
    {...props}
    aria-invalid={error ? 'true' : props['aria-invalid']}
    aria-describedby={describedByFor(error, props.id, props['aria-describedby'])}
    className={cx(inputClass, error && inputErrorClass, className)}
  />
);

export const Textarea = ({ className = '', error, ...props }) => (
  <textarea
    {...props}
    aria-invalid={error ? 'true' : props['aria-invalid']}
    aria-describedby={describedByFor(error, props.id, props['aria-describedby'])}
    className={cx(inputClass, 'min-h-24 resize-y leading-relaxed', error && inputErrorClass, className)}
  />
);

export const Select = ({ className = '', error, children, ...props }) => (
  <select
    {...props}
    aria-invalid={error ? 'true' : props['aria-invalid']}
    aria-describedby={describedByFor(error, props.id, props['aria-describedby'])}
    className={cx(selectClass, error && inputErrorClass, className)}
  >
    {children}
  </select>
);

export const Alert = ({ tone = 'error', children, onDismiss, className = '', icon: CustomIcon }) => {
  const styles = {
    error: 'border-clay/25 bg-clay/[0.06] text-clay',
    success: 'border-forest/20 bg-forest/[0.05] text-forest',
    info: 'border-dust/25 bg-dust/[0.06] text-dust',
    warning: 'border-brass/30 bg-brass/[0.08] text-brass',
  };
  const icons = {
    error: AlertCircle,
    success: CheckCircle2,
    info: Info,
    warning: AlertCircle,
  };
  const Icon = CustomIcon || icons[tone] || Info;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-control border px-4 py-3 text-sm leading-relaxed', styles[tone], className)}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="-mr-2 -mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-control text-current opacity-80 transition duration-micro ease-standard hover:bg-ink/[0.06] hover:opacity-100"
          aria-label="Dismiss message"
        >
          <X size={16} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};

export const Spinner = ({ size = 18, className = '', label }) => (
  <Loader2
    size={size}
    className={cx('animate-spin', className)}
    aria-hidden={label ? undefined : 'true'}
    role={label ? 'status' : undefined}
    aria-label={label}
  />
);

export const Skeleton = ({ className = '' }) => (
  <div className={cx('skeleton rounded-control', className)} aria-hidden="true" />
);

export const Eyebrow = ({ children, className = '' }) => (
  <p className={cx('text-eyebrow font-semibold uppercase text-forest', className)}>{children}</p>
);

export const PageIntro = ({ title, description, actions, eyebrow, children, className = '' }) => (
  <header className={cx('flex flex-col gap-6 md:flex-row md:items-end md:justify-between', className)}>
    <div className="min-w-0 max-w-2xl">
      {eyebrow ? <Eyebrow className="mb-3">{eyebrow}</Eyebrow> : null}
      <h1 className="text-balance font-display text-page-title-mobile font-semibold text-ink sm:text-page-title">
        {title}
      </h1>
      {description ? <p className="mt-3 text-pretty text-sm leading-relaxed text-muted sm:text-base">{description}</p> : null}
      {children}
    </div>
    {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
  </header>
);

export const SectionHeader = ({
  eyebrow,
  title,
  description,
  actions,
  as: Heading = 'h2',
  headingId,
  className = '',
}) => {
  const HeadingTag = Heading;
  return (
    <div className={cx('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0 max-w-2xl">
        {eyebrow ? <Eyebrow className="mb-2">{eyebrow}</Eyebrow> : null}
        <HeadingTag
          id={headingId}
          className="text-balance font-display text-section-title-mobile font-semibold text-ink sm:text-section-title"
        >
          {title}
        </HeadingTag>
        {description ? <p className="mt-3 text-pretty text-sm leading-relaxed text-muted sm:text-base">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
};

export const Toolbar = ({ children, className = '', label, ...props }) => (
  <div
    role={label ? 'group' : undefined}
    aria-label={label}
    className={cx('flex flex-wrap items-center gap-2', className)}
    {...props}
  >
    {children}
  </div>
);

export const ProgressBar = ({ value = 0, tone = 'accent', className = '', label }) => {
  const safeValue = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  const tones = {
    accent: 'bg-forest',
    success: 'bg-forest',
    info: 'bg-dust',
    warning: 'bg-brass-400',
    coral: 'bg-ember',
  };
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={safeValue}
      aria-valuetext={`${safeValue}%`}
      aria-label={label || 'Progress'}
      className={cx('h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]', className)}
    >
      <div
        aria-hidden="true"
        className={cx(
          'h-full w-full origin-left rounded-full transition-transform duration-overlay ease-standard',
          tones[tone] || tones.accent
        )}
        style={{ transform: `scaleX(${safeValue / 100})` }}
      />
    </div>
  );
};

export const EmptyState = ({ icon: Icon, title, description, action, className = '' }) => (
  <div
    className={cx(
      'flex flex-col items-center justify-center rounded-card border border-dashed border-line bg-panel/60 px-6 py-14 text-center',
      className
    )}
  >
    {Icon ? (
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-line bg-raised text-forest">
        <Icon size={20} aria-hidden="true" />
      </span>
    ) : null}
    <h3 className="font-display text-card-title-mobile font-semibold text-ink sm:text-card-title">{title}</h3>
    {description ? <p className="mt-2 max-w-sm text-pretty text-sm leading-relaxed text-muted">{description}</p> : null}
    {action ? <div className="mt-5">{action}</div> : null}
  </div>
);

export const ErrorState = ({ title = 'This page could not load', message, onRetry, className = '' }) => (
  <div className={cx('rounded-card border border-clay/25 bg-clay/[0.04] px-6 py-10 text-center', className)} role="alert">
    <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-clay/25 bg-clay/[0.08] text-clay">
      <AlertCircle size={20} aria-hidden="true" />
    </span>
    <h2 className="font-display text-card-title-mobile font-semibold text-ink sm:text-card-title">{title}</h2>
    {message ? <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">{message}</p> : null}
    {onRetry ? (
      <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry} className="mt-5">
        Try again
      </Button>
    ) : null}
  </div>
);

export const Metric = ({ label, value, hint, icon: Icon, tone = 'neutral', className = '' }) => {
  const toneText = {
    neutral: 'text-ink',
    accent: 'text-forest',
    success: 'text-forest',
    info: 'text-dust',
    warning: 'text-brass',
    error: 'text-clay',
    danger: 'text-clay',
    coral: 'text-ember-600',
  };
  return (
    <div className={cx(cardClass, 'flex flex-col justify-between gap-5 p-6', className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-eyebrow font-semibold uppercase text-muted">{label}</span>
        {Icon ? (
          <span className="flex h-9 w-9 items-center justify-center rounded-control border border-line bg-raised text-forest">
            <Icon size={16} aria-hidden="true" />
          </span>
        ) : null}
      </div>
      <div>
        <div className={cx('tabular font-display text-section-title font-semibold leading-none', toneText[tone] || toneText.neutral)}>
          {value}
        </div>
        {hint ? <p className="mt-2 text-xs leading-relaxed text-muted">{hint}</p> : null}
      </div>
    </div>
  );
};

export const StatStrip = ({ children, columns = 3, className = '', ...props }) => {
  const layouts = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-2 lg:grid-cols-3',
    4: 'sm:grid-cols-2 xl:grid-cols-4',
  };
  return (
    <div className={cx('grid gap-4', layouts[columns] || layouts[3], className)} {...props}>
      {children}
    </div>
  );
};

export const DataCard = ({
  as: Comp = 'section',
  title,
  description,
  actions,
  children,
  headingAs: Heading = 'h3',
  className = '',
  ...props
}) => {
  const HeadingTag = Heading;
  return (
    <Card as={Comp} variant="compact" className={cx('overflow-hidden', className)} {...props}>
      {title || description || actions ? (
        <div className="flex flex-col gap-3 border-b border-line/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {title ? (
              <HeadingTag className="font-display text-card-title-mobile font-semibold text-ink sm:text-card-title">
                {title}
              </HeadingTag>
            ) : null}
            {description ? <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className="px-5 py-4">{children}</div>
    </Card>
  );
};

export const ListRow = ({
  as: Comp = 'div',
  leading,
  title,
  description,
  meta,
  trailing,
  interactive = false,
  className = '',
  ...props
}) => {
  const Tag = Comp;
  return (
    <Tag
      className={cx(
        'flex items-start gap-3 rounded-control px-3 py-3',
        interactive &&
          'cursor-pointer transition duration-micro ease-standard hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:bg-ink/[0.06]',
        className
      )}
      {...props}
    >
      {leading ? <div className="shrink-0">{leading}</div> : null}
      <div className="min-w-0 flex-1">
        {title ? <div className="text-sm font-medium leading-snug text-ink">{title}</div> : null}
        {description ? <div className="mt-1 text-xs leading-relaxed text-muted">{description}</div> : null}
        {meta ? <div className="tabular mt-1 text-xs text-tertiary">{meta}</div> : null}
      </div>
      {trailing ? <div className="flex shrink-0 items-center gap-2">{trailing}</div> : null}
    </Tag>
  );
};

export const ConfirmDialog = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !loading) onCancel?.();
    };
    document.addEventListener('keydown', onKeyDown);
    cancelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-overlay flex items-end justify-center bg-ink/40 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !loading) onCancel?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="w-full max-w-md rounded-sheet border border-line bg-overlay p-6 shadow-overlay"
      >
        <h2 id={titleId} className="font-display text-card-title font-semibold text-ink">
          {title}
        </h2>
        {description ? (
          <p id={descriptionId} className="mt-2 text-pretty text-sm leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};

export const InlineLink = ({ to, children, className = '', ...props }) => (
  <Link
    to={to}
    className={cx(
      'font-medium text-forest underline-offset-4 transition-colors duration-micro ease-standard hover:text-primary-hover hover:underline',
      className
    )}
    {...props}
  >
    {children}
  </Link>
);

export const SectionRule = ({ className = '' }) => (
  <div className={cx('h-px w-full bg-line', className)} aria-hidden="true" />
);
