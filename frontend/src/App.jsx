import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ActiveStreamProvider } from './context/ActiveStreamContext';
import { ThemeProvider } from './context/ThemeContext';
import Navbar from './components/Navbar';
import SidePanel from './components/SidePanel';
import Footer from './components/Footer';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import SubStreamDetails from './pages/SubStreamDetails';
import RoleDetails from './pages/RoleDetails';
import AdminDashboard from './pages/AdminDashboard';
import AdminDiscoveryJobs from './pages/AdminDiscoveryJobs';
import Feedback from './pages/Feedback';
import SearchPage from './pages/SearchPage';
import JobApplications from './pages/JobApplications';
import ResumeBuilder from './pages/ResumeBuilder';
import LearningStudio from './pages/LearningStudio';
import ProtectedRoute from './components/ProtectedRoute';
import { motionTokens } from './lib/motion';

const PUBLIC_PATHS = new Set(['/', '/login', '/register']);

const ScrollReset = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const container = document.getElementById('main-scroll');
    if (container) container.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);

  return null;
};

const RouteFade = ({ children }) => {
  const { pathname } = useLocation();
  const reduceMotion = useReducedMotion();

  return (
    <Motion.div
      key={pathname}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduceMotion
          ? { duration: 0 }
          : { duration: motionTokens.duration.route, ease: motionTokens.ease.editorial }
      }
      className="w-full"
    >
      {children}
    </Motion.div>
  );
};

const Shell = () => {
  const location = useLocation();
  const { user } = useAuth();
  const isPublic = PUBLIC_PATHS.has(location.pathname);
  const showSidePanel = Boolean(user && user.role !== 'admin' && !isPublic);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <a
        href="#main-scroll"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-skip focus:rounded-control focus:bg-forest focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-cream"
      >
        Skip to main content
      </a>
      <ScrollReset />
      <Navbar isPublicRoute={isPublic} />
      <div className="flex min-h-0 flex-1 pt-16">
        {showSidePanel ? <SidePanel /> : null}
        <main id="main-scroll" tabIndex={-1} className="app-scroll min-w-0 flex-1 overflow-y-auto outline-none">
          <div className="flex min-h-full flex-col">
            <div className="flex-1">
              <RouteFade>
                <Routes>
                  <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />

                {/* Student routes */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <Dashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/feedback"
                  element={
                    <ProtectedRoute>
                      <Feedback />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/search"
                  element={
                    <ProtectedRoute>
                      <SearchPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/applications"
                  element={
                    <ProtectedRoute>
                      <JobApplications />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/resume"
                  element={
                    <ProtectedRoute>
                      <ResumeBuilder />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <Profile />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/learn/:courseId"
                  element={
                    <ProtectedRoute>
                      <LearningStudio />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/streams/:streamSlug/substreams/:subStreamSlug"
                  element={
                    <ProtectedRoute>
                      <SubStreamDetails />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/role/:id"
                  element={
                    <ProtectedRoute>
                      <RoleDetails />
                    </ProtectedRoute>
                  }
                />

                {/* Admin routes */}
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/discovery"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminDiscoveryJobs />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </RouteFade>
            </div>
            <Footer />
          </div>
        </main>
      </div>
    </div>
  );
};

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <ActiveStreamProvider>
            <Shell />
          </ActiveStreamProvider>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
