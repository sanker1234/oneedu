import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Briefcase,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import NotificationCenter from './NotificationCenter';
import { Avatar, Brand, Button } from './ui';
import { cx } from '../lib/styles';
import { motionTokens } from '../lib/motion';

const sectionLinks = [
  { label: 'Why OneEdu', to: '/#benefits' },
  { label: 'How it works', to: '/#how-it-works' },
  { label: 'Career paths', to: '/#career-paths' },
  { label: 'Inside the product', to: '/#preview' },
];

const studentLinks = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Explore', to: '/search', icon: Search },
  { label: 'Applications', to: '/applications', icon: Briefcase },
  { label: 'Resume', to: '/resume', icon: FileText },
  { label: 'Feedback', to: '/feedback', icon: MessageSquare },
];

const Navbar = ({ isPublicRoute = false }) => {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menu, setMenu] = useState({ open: false, path: location.pathname });
  const reduceMotion = useReducedMotion();
  const menuRef = useRef(null);

  const isLanding = location.pathname === '/';
  const isAdmin = user?.role === 'admin';
  const homeTarget = user && !isLanding ? (isAdmin ? '/admin' : '/dashboard') : '/';
  // The menu closes itself when the route changes, without a state-setting effect.
  const menuOpen = menu.open && menu.path === location.pathname;
  const setMenuOpen = (next) =>
    setMenu({
      open: typeof next === 'function' ? next(menuOpen) : next,
      path: location.pathname,
    });
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenu({ open: false, path: location.pathname });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, location.pathname]);

  const handleLogout = () => {
    closeMenu();
    logout();
    navigate('/login');
  };

  const isActive = (to) =>
    to === '/dashboard' ? location.pathname === '/dashboard' : location.pathname === to || location.pathname.startsWith(`${to}/`);

  const navLinkClass = (to) =>
    cx(
      'inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-meta font-medium transition-colors duration-micro ease-standard',
      isActive(to) ? 'bg-forest/[0.08] text-forest' : 'text-muted hover:bg-ink/[0.05] hover:text-ink'
    );

  return (
    <header className="no-print fixed inset-x-0 top-0 z-navigation border-b border-line/70 bg-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Brand to={homeTarget} onClick={closeMenu} />

        {isPublicRoute ? (
          <>
            <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
              {sectionLinks.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="rounded-full px-3.5 py-2 text-meta font-medium text-muted transition-colors duration-micro ease-standard hover:bg-ink/[0.05] hover:text-ink"
                >
                  {link.label}
                </Link>
              ))}
            </nav>

            <div className="hidden items-center gap-3 lg:flex">
              {loading ? (
                <div className="h-9 w-24 animate-pulse rounded-full bg-ink/[0.06]" aria-hidden="true" />
              ) : user ? (
                <Button as={Link} to={isAdmin ? '/admin' : '/dashboard'} size="sm" icon={LayoutDashboard}>
                  {isAdmin ? 'Admin console' : 'Open dashboard'}
                </Button>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="rounded-full px-3.5 py-2 text-meta font-medium text-muted transition-colors duration-micro ease-standard hover:text-ink"
                  >
                    Log in
                  </Link>
                  <Button as={Link} to="/register" size="sm" icon={ArrowRight} className="flex-row-reverse">
                    Get started
                  </Button>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <nav aria-label="Application" className="hidden items-center gap-0.5 lg:flex">
              {isAdmin ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1.5 text-xs font-medium text-muted">
                  <ShieldCheck size={13} className="text-forest" aria-hidden="true" />
                  Administration
                </span>
              ) : (
                studentLinks.map(({ label, to, icon: Icon }) => (
                  <Link key={to} to={to} className={navLinkClass(to)}>
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </Link>
                ))
              )}
            </nav>

            <div className="ml-auto flex items-center gap-2 lg:ml-4">
              {loading ? (
                <div className="h-8 w-8 animate-pulse rounded-full bg-ink/[0.06]" aria-hidden="true" />
              ) : user && user._id ? (
                <>
                  <NotificationCenter />
                  <Link
                    to="/profile"
                    className="hidden items-center gap-2.5 rounded-full py-1 pl-1 pr-3 transition-colors duration-micro ease-standard hover:bg-ink/[0.04] sm:inline-flex"
                    aria-label={`Your profile: ${user.name}`}
                  >
                    <Avatar name={user.name} src={user.avatar} size="sm" />
                    <span className="hidden max-w-[9rem] truncate text-meta font-medium text-ink xl:inline">
                      {user.name}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="Log out"
                    aria-label="Log out"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted transition-colors duration-micro ease-standard hover:bg-clay/[0.08] hover:text-clay lg:h-9 lg:w-9"
                  >
                    <LogOut size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((open) => !open)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-line bg-panel text-ink transition-colors duration-micro ease-standard hover:border-forest/35 lg:hidden"
                    aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                    aria-expanded={menuOpen}
                    aria-controls="app-mobile-menu"
                  >
                    {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
                  </button>
                </>
              ) : (
                <Button as={Link} to="/login" size="sm" variant="secondary">
                  Log in
                </Button>
              )}
            </div>
          </>
        )}

        {isPublicRoute ? (
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-line bg-panel text-ink transition-colors duration-micro ease-standard hover:border-forest/35 lg:hidden"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
          >
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        ) : null}
      </div>

      <AnimatePresence>
        {menuOpen ? (
          <Motion.div
            initial={reduceMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={reduceMotion ? { duration: 0 } : { duration: motionTokens.duration.overlay, ease: motionTokens.ease.editorial }}
            className="border-t border-line bg-panel"
          >
            {isPublicRoute ? (
              <div id="public-mobile-menu" className="px-4 pb-5 pt-4 lg:hidden">
                <nav aria-label="Mobile primary" className="flex flex-col">
                  {sectionLinks.map((link) => (
                    <Link
                      key={link.to}
                      to={link.to}
                      onClick={closeMenu}
                      className="rounded-control px-3 py-3 text-sm font-medium text-ink/80 transition-colors duration-micro ease-standard hover:bg-ink/[0.04]"
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
                <div className="mt-2 grid gap-2 border-t border-line pt-4">
                  {user ? (
                    <Button as={Link} to={isAdmin ? '/admin' : '/dashboard'} onClick={closeMenu} icon={LayoutDashboard}>
                      {isAdmin ? 'Open admin console' : 'Open dashboard'}
                    </Button>
                  ) : (
                    <>
                      <Button as={Link} to="/register" onClick={closeMenu}>
                        Get started
                      </Button>
                      <Button as={Link} to="/login" variant="secondary" onClick={closeMenu}>
                        Log in
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ) : user ? (
              <div id="app-mobile-menu" ref={menuRef} className="px-4 pb-5 pt-4 lg:hidden">
                <Link
                  to="/profile"
                  onClick={closeMenu}
                  className="mb-3 flex items-center gap-3 rounded-control border border-line bg-raised px-3 py-3"
                >
                  <Avatar name={user.name} src={user.avatar} size="sm" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">{user.name}</span>
                    <span className="block truncate text-xs text-muted">{user.email}</span>
                  </span>
                </Link>
                <nav aria-label="Mobile app navigation" className="flex flex-col gap-0.5">
                  {isAdmin ? (
                    <Link
                      to="/admin"
                      onClick={closeMenu}
                      className="flex min-h-11 items-center gap-3 rounded-control px-3 py-3 text-sm font-medium text-ink/80 transition-colors duration-micro ease-standard hover:bg-ink/[0.04]"
                    >
                      <ShieldCheck size={16} aria-hidden="true" /> Admin console
                    </Link>
                  ) : (
                    studentLinks.map(({ label, to, icon: Icon }) => (
                      <Link
                        key={to}
                        to={to}
                        onClick={closeMenu}
                        className={cx(
                          'flex min-h-11 items-center gap-3 rounded-control px-3 py-3 text-sm font-medium transition-colors duration-micro ease-standard',
                          isActive(to) ? 'bg-forest/[0.07] text-forest' : 'text-ink/80 hover:bg-ink/[0.04]'
                        )}
                      >
                        <Icon size={16} aria-hidden="true" /> {label}
                      </Link>
                    ))
                  )}
                  <Link
                    to="/profile"
                    onClick={closeMenu}
                    className="flex min-h-11 items-center gap-3 rounded-control px-3 py-3 text-sm font-medium text-ink/80 transition-colors duration-micro ease-standard hover:bg-ink/[0.04]"
                  >
                    <UserRound size={16} aria-hidden="true" /> Profile
                  </Link>
                </nav>
                <Button variant="danger" icon={LogOut} onClick={handleLogout} className="mt-3 w-full">
                  Log out
                </Button>
              </div>
            ) : null}
          </Motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
};

export default Navbar;
