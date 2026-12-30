import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Alert, Button, Field, Input } from '../components/ui';
import AuthLayout from '../components/AuthLayout';
import { cx, friendlyError } from '../lib/styles';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const loginPoints = [
  'Your branch, specialization and role roadmaps in one view.',
  'Courses and skill levels exactly where you left them.',
  'A live application tracker and a resume you can update.',
];

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const { login, user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Only redirect visitors who arrive already signed in. After a form
    // submission handleSubmit owns the navigation target (including state.from).
    if (!authLoading && user && !submittingRef.current) {
      navigate(user.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    }
  }, [user, authLoading, navigate]);

  const validate = () => {
    const nextErrors = {};
    if (!email.trim()) nextErrors.email = 'Enter your email address.';
    else if (!emailPattern.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!password) nextErrors.password = 'Enter your password.';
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
      const loggedInUser = await login(email.trim(), password);
      const from = location.state?.from;
      const canReturn =
        typeof from === 'string' && from.startsWith('/') && !(from.startsWith('/admin') && loggedInUser.role !== 'admin');
      navigate(canReturn ? from : loggedInUser.role === 'admin' ? '/admin' : '/dashboard', { replace: true });
    } catch (err) {
      submittingRef.current = false;
      setError(friendlyError(err, 'Could not sign in. Check your credentials and try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Sign in to your plan."
      description="Continue with your branch, courses, applications and resume — all in the same workspace."
      aside={{
        image:
          'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?auto=format&fit=crop&w=1200&q=80',
        imageAlt: 'A young professional working at a desk with a laptop',
        caption: 'Your workspace',
        heading: 'The plan you built is still exactly where you left it.',
        points: loginPoints,
      }}
      footer={
        <p className="text-sm text-muted">
          New to OneEdu?{' '}
          <Link to="/register" className="font-medium text-forest underline-offset-4 hover:underline">
            Create an account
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
        <Field label="Email address" htmlFor="login-email" error={errors.email}>
          <div className="relative">
            <Mail
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="login-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
              }}
              error={errors.email}
              disabled={loading}
              className="pl-10"
              required
            />
          </div>
        </Field>

        <Field label="Password" htmlFor="login-password" error={errors.password}>
          <div className="relative">
            <Lock
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
              aria-hidden="true"
            />
            <Input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
              }}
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

        <Button type="submit" size="lg" loading={loading} className="w-full" icon={ArrowRight}>
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-6 rounded-lg border border-line bg-panel px-4 py-3">
        <p className="text-xs leading-relaxed text-muted">
          Signing in returns you to the page you were viewing. Sessions are stored with the same token handling as
          before.
        </p>
      </div>
    </AuthLayout>
  );
};

export default Login;
