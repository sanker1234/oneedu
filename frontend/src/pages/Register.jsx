import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Field, Input } from '../components/ui';
import AuthLayout from '../components/AuthLayout';
import { cx, friendlyError } from '../lib/styles';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const registerPoints = [
  'Choose your branch and see the specializations inside it.',
  'Follow role roadmaps with the skills and courses they expect.',
  'Keep applications, progress and your resume in one workspace.',
];

const Register = () => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const { register, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // Only redirect visitors who arrive already signed in. After registering,
    // handleSubmit navigates with the one-time welcome state.
    if (!authLoading && user && !submittingRef.current) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    }
  }, [user, authLoading, navigate]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const passwordChecks = {
    length: formData.password.length >= 6,
    uppercase: /[A-Z]/.test(formData.password),
    matches: formData.confirmPassword.length > 0 && formData.password === formData.confirmPassword,
  };

  const validate = () => {
    const nextErrors = {};
    const trimmedName = formData.name.trim();
    const trimmedEmail = formData.email.trim();

    if (!trimmedName) nextErrors.name = 'Enter your full name.';
    else if (trimmedName.length < 2) nextErrors.name = 'Name must be at least 2 characters.';

    if (!trimmedEmail) nextErrors.email = 'Enter your email address.';
    else if (!emailPattern.test(trimmedEmail)) nextErrors.email = 'Enter a valid email address.';

    if (!formData.password) nextErrors.password = 'Create a password.';
    else if (formData.password.length < 6) nextErrors.password = 'Use at least 6 characters.';
    else if (!/[A-Z]/.test(formData.password)) nextErrors.password = 'Include at least one uppercase letter.';
    else if (new TextEncoder().encode(formData.password).length > 72) nextErrors.password = 'Password is too long.';

    if (!formData.confirmPassword) nextErrors.confirmPassword = 'Confirm your password.';
    else if (formData.password !== formData.confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (!validate()) return;

    submittingRef.current = true;
    setLoading(true);
    try {
      await register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
      });
      navigate('/dashboard', { replace: true, state: { welcome: true } });
    } catch (err) {
      submittingRef.current = false;
      setError(friendlyError(err, 'Registration failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const criteria = [
    { key: 'length', label: 'At least 6 characters', met: passwordChecks.length },
    { key: 'uppercase', label: 'One uppercase letter', met: passwordChecks.uppercase },
    { key: 'matches', label: 'Passwords match', met: passwordChecks.matches },
  ];

  return (
    <AuthLayout
      eyebrow="Get started"
      title="Create your OneEdu account."
      description="One account for your branch, learning plan, applications and resume. It takes less than a minute."
      aside={{
        image:
          'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1200&q=80',
        imageAlt: 'Students working together on a career plan',
        caption: 'Start with a direction',
        heading: 'A career plan is easier to follow when the next step is visible.',
        points: registerPoints,
      }}
      footer={
        <p className="text-sm text-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-forest underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      }
    >
      {error ? (
        <Alert tone="error" onDismiss={() => setError('')}>
          {error}
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className={cx('space-y-5', error && 'mt-5')}>
        <Field label="Full name" htmlFor="register-name" error={errors.name}>
          <div className="relative">
            <User
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="register-name"
              name="name"
              type="text"
              autoComplete="name"
              placeholder="Your full name"
              value={formData.name}
              onChange={handleChange}
              error={errors.name}
              disabled={loading}
              className="pl-10"
              required
            />
          </div>
        </Field>

        <Field label="Email address" htmlFor="register-email" error={errors.email}>
          <div className="relative">
            <Mail
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="register-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={formData.email}
              onChange={handleChange}
              error={errors.email}
              disabled={loading}
              className="pl-10"
              required
            />
          </div>
        </Field>

        <Field label="Password" htmlFor="register-password" error={errors.password}>
          <div className="relative">
            <Lock
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="register-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Create a password"
              value={formData.password}
              onChange={handleChange}
              error={errors.password}
              disabled={loading}
              className="pl-10 pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:opacity-50"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              disabled={loading}
            >
              {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
        </Field>

        <Field label="Confirm password" htmlFor="register-confirm" error={errors.confirmPassword}>
          <div className="relative">
            <Lock
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="register-confirm"
              name="confirmPassword"
              type={showConfirm ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={formData.confirmPassword}
              onChange={handleChange}
              error={errors.confirmPassword}
              disabled={loading}
              className="pl-10 pr-11"
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirm((visible) => !visible)}
              className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink disabled:opacity-50"
              aria-label={showConfirm ? 'Hide password confirmation' : 'Show password confirmation'}
              aria-pressed={showConfirm}
              disabled={loading}
            >
              {showConfirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </div>
        </Field>

        <ul className="grid gap-2 sm:grid-cols-3" aria-label="Password requirements">
          {criteria.map((item) => (
            <li
              key={item.key}
              className={cx(
                'inline-flex items-center gap-1.5 text-[11px] leading-tight transition-colors',
                item.met ? 'text-forest' : 'text-faint'
              )}
            >
              <span
                className={cx(
                  'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
                  item.met ? 'border-forest/30 bg-forest/[0.08]' : 'border-line bg-panel'
                )}
              >
                <Check size={9} className={item.met ? 'opacity-100' : 'opacity-25'} aria-hidden="true" />
              </span>
              {item.label}
            </li>
          ))}
        </ul>

        <Button type="submit" size="lg" loading={loading} className="w-full" icon={ArrowRight}>
          {loading ? 'Creating your account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-5 text-xs leading-relaxed text-faint">
        Your branch is chosen after registration, from the dashboard. No extra fields are required to create the
        account.
      </p>
    </AuthLayout>
  );
};

export default Register;
