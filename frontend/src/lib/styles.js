export const cx = (...values) => values.filter(Boolean).join(' ');

export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest';

export const buttonStyles = ({ variant = 'primary', size = 'md' } = {}) => {
  const base =
    'inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-medium transition duration-micro ease-standard focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none aria-[busy=true]:cursor-wait';
  const sizes = {
    // Mobile-first 44px touch targets that settle to desktop control heights.
    sm: 'h-11 px-4 text-xs sm:h-9 sm:px-3',
    md: 'h-11 px-4 text-sm sm:h-10',
    lg: 'h-12 px-6 text-[0.95rem]',
  };
  const variants = {
    primary: 'bg-primary font-semibold text-cream shadow-soft hover:bg-primary-hover',
    secondary: 'border border-line bg-panel text-ink hover:border-forest/30 hover:bg-raised',
    ghost: 'text-ink/80 hover:bg-ink/[0.05] hover:text-ink',
    outline: 'border border-forest/35 text-forest hover:border-forest/60 hover:bg-forest/[0.06]',
    accent: 'bg-ember font-semibold text-ember-950 hover:bg-ember-600 hover:text-cream',
    danger: 'border border-clay/35 bg-panel text-clay hover:border-clay/50 hover:bg-clay/[0.07]',
    subtle: 'bg-ink/[0.05] text-muted hover:bg-ink/[0.08] hover:text-ink',
  };
  return cx(base, sizes[size] || sizes.md, variants[variant] || variants.primary);
};

export const inputClass =
  'min-h-11 w-full rounded-control border border-line bg-panel px-4 py-2.5 text-sm text-ink placeholder:text-tertiary transition duration-micro ease-standard focus:border-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-not-allowed disabled:bg-raised/60 disabled:opacity-60';

export const inputErrorClass = 'border-clay/70 focus:border-clay';

export const selectClass = `${inputClass} appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%235B6A61' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")] bg-[length:16px_16px] bg-[right_0.75rem_center] bg-no-repeat pr-10`;

export const cardClass =
  'rounded-card border border-line/80 bg-panel shadow-soft';

export const interactiveCardClass =
  'cursor-pointer transition duration-overlay ease-standard hover:-translate-y-0.5 hover:border-forest/25 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest active:translate-y-0 active:shadow-soft';

export const badgeStyles = (tone = 'neutral') => {
  const tones = {
    neutral: 'border-line bg-raised text-muted',
    accent: 'border-ember/30 bg-ember/10 text-ember-600',
    success: 'border-forest/20 bg-forest/[0.07] text-forest',
    warning: 'border-brass/25 bg-brass/[0.09] text-brass',
    danger: 'border-clay/25 bg-clay/[0.08] text-clay',
    error: 'border-clay/25 bg-clay/[0.08] text-clay',
    info: 'border-dust/25 bg-dust/[0.08] text-dust',
    information: 'border-dust/25 bg-dust/[0.08] text-dust',
  };
  return cx(
    'inline-flex items-center gap-1.5 whitespace-nowrap rounded-small border px-2 py-0.5 text-[11px] font-medium leading-5',
    tones[tone] || tones.neutral
  );
};

// Canonical semantic tone maps for domain badges. Pages can adopt these
// incrementally without changing their existing domain rules.
export const badgeTones = {
  access: (type) => (String(type || '').toLowerCase() === 'paid' ? 'warning' : 'success'),
  level: {
    Beginner: 'info',
    Intermediate: 'warning',
    Advanced: 'success',
  },
  applicationStatus: {
    applied: 'info',
    interviewing: 'warning',
    offered: 'success',
    rejected: 'danger',
    withdrawn: 'neutral',
  },
  discoveryApproval: {
    pending: 'warning',
    approved: 'success',
    rejected: 'danger',
  },
  discoveryPublication: (published) => (published ? 'info' : 'neutral'),
};

export const friendlyError = (error, fallback = 'Something went wrong. Please try again.') => {
  if (!error) return fallback;
  if (error.code === 'ERR_NETWORK') return 'Cannot reach the OneEdu API. Check that the backend server is running.';
  if (error.response?.data?.message) return error.response.data.message;
  if (Array.isArray(error.response?.data?.errors) && error.response.data.errors.length > 0) {
    return error.response.data.errors.join('. ');
  }
  if (error.response?.data?.errors && typeof error.response.data.errors === 'string') {
    return error.response.data.errors;
  }
  if (error.message && error.message !== 'Network Error') return error.message;
  return fallback;
};

export const initialsOf = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'OE';

export const formatDate = (value, options) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, options || { year: 'numeric', month: 'short', day: 'numeric' });
};
