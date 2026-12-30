import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Brand } from './ui';

const Footer = () => {
  const { user } = useAuth();
  const year = new Date().getFullYear();
  const linkClass =
    'inline-flex min-h-11 items-center transition-colors duration-micro ease-standard hover:text-forest sm:min-h-0';

  return (
    <footer className="no-print mt-auto border-t border-line/70 bg-canvas">
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-sm">
            <Brand className="w-fit" />
            <p className="mt-4 text-sm leading-relaxed text-muted">
              Career guidance, structured learning and job tracking for students and early-career professionals.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-10 sm:gap-16">
            <div>
              <p className="text-eyebrow font-semibold uppercase text-tertiary">Platform</p>
              <nav aria-label="Platform" className="mt-2 flex flex-col gap-1 text-sm text-muted sm:mt-4 sm:gap-2">
                {user ? (
                  <>
                    <Link to={user.role === 'admin' ? '/admin' : '/dashboard'} className={linkClass}>
                      {user.role === 'admin' ? 'Admin console' : 'Dashboard'}
                    </Link>
                    <Link to="/search" className={linkClass}>Explore catalogue</Link>
                    <Link to="/applications" className={linkClass}>Applications</Link>
                    <Link to="/resume" className={linkClass}>Resume</Link>
                  </>
                ) : (
                  <>
                    <Link to="/#benefits" className={linkClass}>Why OneEdu</Link>
                    <Link to="/#how-it-works" className={linkClass}>How it works</Link>
                    <Link to="/#career-paths" className={linkClass}>Career paths</Link>
                  </>
                )}
              </nav>
            </div>
            <div>
              <p className="text-eyebrow font-semibold uppercase text-tertiary">Account</p>
              <nav aria-label="Account" className="mt-2 flex flex-col gap-1 text-sm text-muted sm:mt-4 sm:gap-2">
                {user ? (
                  <>
                    <Link to="/profile" className={linkClass}>Profile</Link>
                    <Link to="/feedback" className={linkClass}>Feedback</Link>
                  </>
                ) : (
                  <>
                    <Link to="/login" className={linkClass}>Log in</Link>
                    <Link to="/register" className={linkClass}>Create account</Link>
                  </>
                )}
              </nav>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-line/70 pt-6 text-xs text-tertiary sm:flex-row sm:items-center sm:justify-between">
          <span>© {year} OneEdu. All rights reserved.</span>
          <span>Built for students making their first career decisions.</span>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
