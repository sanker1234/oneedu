import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  GraduationCap,
  Lock,
  LogOut,
  Mail,
  Plus,
  Save,
  Settings,
  Target,
  User as UserIcon,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  ProgressBar,
  Select,
  Skeleton,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { getStreamId } from '../context/userNormalization';
import { cx, friendlyError } from '../lib/styles';

const levelPercent = { Beginner: 34, Intermediate: 67, Advanced: 100 };
const levelTone = { Beginner: 'info', Intermediate: 'warning', Advanced: 'success' };
const levels = ['Beginner', 'Intermediate', 'Advanced'];

const PasswordInput = ({ id, label, value, onChange, show, onToggle, autoComplete, error, hint }) => (
  <Field label={label} htmlFor={id} error={error} hint={hint}>
    <div className="relative">
      <Lock size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        error={error}
        className="pl-10 pr-11"
        required
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        aria-pressed={show}
        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-faint transition-colors hover:bg-ink/[0.05] hover:text-ink"
      >
        {show ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
      </button>
    </div>
  </Field>
);

const Profile = () => {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const allowedTabs = user?.role === 'admin' ? ['profile', 'security'] : ['profile', 'progress', 'security'];
  const activeTab = allowedTabs.includes(requestedTab) ? requestedTab : 'profile';

  const [refreshing, setRefreshing] = useState(true);
  const [refreshError, setRefreshError] = useState('');
  const [streams, setStreams] = useState([]);
  const [streamsLoading, setStreamsLoading] = useState(true);
  const [streamsError, setStreamsError] = useState('');

  const [profileData, setProfileData] = useState({ name: user?.name || '', avatar: user?.avatar || '' });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileMessage, setProfileMessage] = useState(null);
  const [isUpdating, setIsUpdating] = useState(false);

  const [branchValue, setBranchValue] = useState(getStreamId(user?.stream) || '');
  const [branchSaving, setBranchSaving] = useState(false);
  const [branchMessage, setBranchMessage] = useState(null);

  const [passwordData, setPasswordData] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordMessage, setPasswordMessage] = useState(null);
  const [showPasswords, setShowPasswords] = useState({ current: false, next: false, confirm: false });
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  const [skillSaving, setSkillSaving] = useState(null);
  const [skillMessage, setSkillMessage] = useState(null);
  const [newSkill, setNewSkill] = useState({ skill: '', level: 'Beginner' });
  const [newSkillError, setNewSkillError] = useState('');

  const selectedStreamId = getStreamId(user?.stream);

  const fetchUserDetails = useCallback(async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      const { data } = await API.get('/auth/me');
      if (data?.data) updateUser(data.data);
    } catch (err) {
      setRefreshError(friendlyError(err, 'Could not refresh your profile details.'));
    } finally {
      setRefreshing(false);
    }
  }, [updateUser]);

  const fetchStreams = useCallback(async () => {
    setStreamsLoading(true);
    setStreamsError('');
    try {
      const { data } = await API.get('/user/streams');
      setStreams(data?.data || []);
    } catch (err) {
      setStreamsError(friendlyError(err, 'Could not load branches.'));
    } finally {
      setStreamsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUserDetails();
    void fetchStreams();
  }, [fetchUserDetails, fetchStreams]);

  useEffect(() => {
    if (!user) return;
    setProfileData({ name: user.name || '', avatar: user.avatar || '' });
    setBranchValue(getStreamId(user.stream) || '');
  }, [user]);

  const handleProfileUpdate = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    const trimmedName = profileData.name.trim();
    if (!trimmedName) nextErrors.name = 'Enter your display name.';
    else if (trimmedName.length < 2) nextErrors.name = 'Name must be at least 2 characters.';
    const avatarValue = profileData.avatar.trim();
    if (avatarValue && !/^https?:\/\//i.test(avatarValue)) {
      nextErrors.avatar = 'Enter an image URL starting with http:// or https://, or clear it to use initials.';
    }
    setProfileErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsUpdating(true);
    setProfileMessage(null);
    try {
      const { data } = await API.put('/auth/updatedetails', {
        name: trimmedName,
        avatar: avatarValue,
      });
      // Merge only the edited fields: the endpoint returns raw course ids in
      // courseProgress, which would replace the populated courses in context.
      updateUser({ ...user, name: data?.data?.name ?? trimmedName, avatar: data?.data?.avatar ?? avatarValue });
      setProfileMessage({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err) {
      setProfileMessage({ type: 'error', text: friendlyError(err, 'Update failed. Please try again.') });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleBranchSave = async () => {
    setBranchSaving(true);
    setBranchMessage(null);
    try {
      const { data } = await API.put('/user/profile', { stream: branchValue || null });
      updateUser({ ...user, stream: getStreamId(data?.data?.stream) });
      setBranchMessage({ type: 'success', text: 'Branch updated.' });
    } catch (err) {
      setBranchMessage({ type: 'error', text: friendlyError(err, 'Could not update your branch.') });
    } finally {
      setBranchSaving(false);
    }
  };

  const handlePasswordUpdate = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!passwordData.currentPassword) nextErrors.currentPassword = 'Enter your current password.';
    if (!passwordData.newPassword) nextErrors.newPassword = 'Enter a new password.';
    else if (passwordData.newPassword.length < 6 || passwordData.newPassword.length > 72) {
      nextErrors.newPassword = 'Use between 6 and 72 characters.';
    } else if (new TextEncoder().encode(passwordData.newPassword).length > 72) {
      nextErrors.newPassword = 'Password cannot exceed 72 bytes.';
    } else if (!/[A-Z]/.test(passwordData.newPassword)) {
      nextErrors.newPassword = 'Include at least one uppercase letter.';
    }
    if (!passwordData.confirmPassword) nextErrors.confirmPassword = 'Confirm your new password.';
    else if (passwordData.newPassword !== passwordData.confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    setPasswordErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsUpdatingPassword(true);
    setPasswordMessage(null);
    try {
      const { data } = await API.put('/auth/updatepassword', {
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      });
      if (data?.token) localStorage.setItem('token', data.token);
      setPasswordMessage({ type: 'success', text: 'Password updated successfully.' });
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPasswordMessage({ type: 'error', text: friendlyError(err, 'Password update failed.') });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const saveSkillLevel = async (skill, level) => {
    setSkillSaving(skill);
    setSkillMessage(null);
    try {
      const { data } = await API.post('/user/skill-progress', { skill, level });
      updateUser({ ...user, skillProgress: data?.data || [] });
      setSkillMessage({ type: 'success', text: `Updated ${skill} to ${level}.` });
    } catch (err) {
      setSkillMessage({ type: 'error', text: friendlyError(err, `Could not update ${skill}.`) });
    } finally {
      setSkillSaving(null);
    }
  };

  const addSkill = async (event) => {
    event.preventDefault();
    const skill = newSkill.skill.trim();
    if (!skill) {
      setNewSkillError('Enter a skill name.');
      return;
    }
    if ((user.skillProgress || []).some((item) => item.skill.toLowerCase() === skill.toLowerCase())) {
      setNewSkillError('That skill is already in your list.');
      return;
    }
    setNewSkillError('');
    setSkillSaving(skill);
    setSkillMessage(null);
    try {
      const { data } = await API.post('/user/skill-progress', { skill, level: newSkill.level });
      updateUser({ ...user, skillProgress: data?.data || [] });
      setNewSkill({ skill: '', level: 'Beginner' });
      setSkillMessage({ type: 'success', text: `${skill} added to your profile.` });
    } catch (err) {
      setSkillMessage({ type: 'error', text: friendlyError(err, `Could not add ${skill}.`) });
    } finally {
      setSkillSaving(null);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  const tabs = [
    { id: 'profile', label: 'Profile', icon: UserIcon },
    ...(user.role !== 'admin' ? [{ id: 'progress', label: 'Learning progress', icon: BookOpen }] : []),
    { id: 'security', label: 'Security', icon: Settings },
  ];

  const avatarPreview = /^https?:\/\//i.test(profileData.avatar.trim()) ? profileData.avatar.trim() : '';
  const currentStream = streams.find((stream) => stream._id === selectedStreamId);
  const skillProgress = user.skillProgress || [];
  const courseProgress = user.courseProgress || [];

  return (
    <PageTransition>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <header className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Account</p>
          <h1 className="mt-3 font-display text-[2.2rem] font-semibold leading-[1.05] tracking-tight text-ink sm:text-[2.7rem]">
            Your profile.
          </h1>
          <p className="mt-3 text-pretty text-sm leading-relaxed text-muted sm:text-base">
            Manage your personal details, branch, skills and account security. Changes save to the same account used
            across your applications.
          </p>
        </header>

        {refreshError ? (
          <Alert tone="warning" onDismiss={() => setRefreshError('')} className="mt-6">
            {refreshError}{' '}
            <button type="button" onClick={() => void fetchUserDetails()} className="font-medium underline underline-offset-4">
              Try again
            </button>
          </Alert>
        ) : null}

        <div className="mt-8 grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
          {/* Sidebar */}
          <aside>
            <div className="border-b border-line pb-5">
              <div className="flex items-center gap-4">
                <Avatar name={user.name} src={user.avatar} size="lg" />
                <div className="min-w-0">
                  <h2 className="truncate font-display text-xl font-semibold leading-tight text-ink">{user.name}</h2>
                  <p className="mt-1 truncate text-xs text-muted">{user.email}</p>
                  <Badge tone={user.role === 'admin' ? 'accent' : 'info'} className="mt-2 capitalize">
                    {user.role}
                  </Badge>
                </div>
              </div>
              <dl className="mt-5 space-y-2.5 text-[13px]">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-faint">Branch</dt>
                  <dd className="max-w-[9rem] text-right text-ink/85">
                    {currentStream?.name || (selectedStreamId ? 'Selected branch' : 'Not selected')}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-faint">Skills</dt>
                  <dd className="text-right text-ink/85">{skillProgress.length}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-faint">Courses</dt>
                  <dd className="text-right text-ink/85">{courseProgress.length}</dd>
                </div>
              </dl>
              {refreshing ? <Skeleton className="mt-4 h-2 w-full" /> : null}
            </div>

            <nav aria-label="Profile sections" className="mt-4 flex gap-1 overflow-x-auto lg:flex-col lg:gap-0.5">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSearchParams(id === 'profile' ? {} : { tab: id }, { replace: true })}
                  aria-current={activeTab === id ? 'page' : undefined}
                  className={cx(
                    'inline-flex shrink-0 items-center gap-2.5 rounded-md border-l-2 px-3 py-2.5 text-left text-[13px] font-medium transition-colors lg:w-full',
                    activeTab === id
                      ? 'border-forest bg-forest/[0.05] text-forest'
                      : 'border-transparent text-muted hover:bg-ink/[0.03] hover:text-ink'
                  )}
                >
                  <Icon size={15} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>

            <Button variant="danger" size="sm" icon={LogOut} onClick={handleLogout} className="mt-5 w-full lg:w-auto">
              Log out
            </Button>
          </aside>

          {/* Content */}
          <div className="min-w-0 space-y-10">
            {activeTab === 'profile' ? (
              <>
                <section className="border-t border-line pt-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl tracking-tight text-ink">Personal details</h2>
                      <p className="mt-1 text-sm text-muted">Update how your name and avatar appear across OneEdu.</p>
                    </div>
                    <Avatar name={profileData.name || user.name} src={avatarPreview} size="md" />
                  </div>

                  {profileMessage ? (
                    <Alert
                      tone={profileMessage.type}
                      className="mt-5"
                      onDismiss={() => setProfileMessage(null)}
                    >
                      {profileMessage.text}
                    </Alert>
                  ) : null}

                  <form onSubmit={handleProfileUpdate} noValidate className="mt-5 space-y-5">
                    <div className="grid gap-5 sm:grid-cols-2">
                      <Field label="Display name" htmlFor="profile-name" error={profileErrors.name}>
                        <div className="relative">
                          <UserIcon size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
                          <Input
                            id="profile-name"
                            type="text"
                            value={profileData.name}
                            onChange={(event) => {
                              setProfileData((prev) => ({ ...prev, name: event.target.value }));
                              if (profileErrors.name) setProfileErrors((prev) => ({ ...prev, name: '' }));
                            }}
                            error={profileErrors.name}
                            autoComplete="name"
                            className="pl-10"
                            required
                          />
                        </div>
                      </Field>

                      <Field label="Email address" htmlFor="profile-email" hint="Email cannot be changed here.">
                        <div className="relative">
                          <Mail size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
                          <Input
                            id="profile-email"
                            type="email"
                            value={user.email}
                            readOnly
                            className="cursor-not-allowed pl-10 text-muted"
                          />
                        </div>
                      </Field>
                    </div>

                    <Field
                      label="Avatar image URL"
                      htmlFor="profile-avatar"
                      optional
                      error={profileErrors.avatar}
                      hint="Leave blank to use your initials. Any square image URL works; DiceBear placeholder avatars are ignored."
                    >
                      <Input
                        id="profile-avatar"
                        type="url"
                        inputMode="url"
                        placeholder="https://example.com/avatar.jpg"
                        value={profileData.avatar}
                        onChange={(event) => {
                          setProfileData((prev) => ({ ...prev, avatar: event.target.value }));
                          if (profileErrors.avatar) setProfileErrors((prev) => ({ ...prev, avatar: '' }));
                        }}
                        error={profileErrors.avatar}
                      />
                    </Field>

                    <div className="flex flex-wrap items-center gap-3">
                      <Button type="submit" loading={isUpdating} icon={Save}>
                        {isUpdating ? 'Saving…' : 'Save profile'}
                      </Button>
                      {profileData.avatar ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setProfileData((prev) => ({ ...prev, avatar: '' }))}
                        >
                          Use initials instead
                        </Button>
                      ) : null}
                    </div>
                  </form>
                </section>

                <section className="border-t border-line pt-8">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-forest">
                      <GraduationCap size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <h2 className="font-display text-xl tracking-tight text-ink">Career branch</h2>
                      <p className="mt-1 text-sm leading-relaxed text-muted">
                        Your branch shapes the specializations and recommended paths on your dashboard.
                      </p>
                    </div>
                  </div>

                  {branchMessage ? (
                    <Alert tone={branchMessage.type} className="mt-5" onDismiss={() => setBranchMessage(null)}>
                      {branchMessage.text}
                    </Alert>
                  ) : null}

                  {streamsError ? (
                    <Alert tone="warning" className="mt-5">
                      {streamsError}{' '}
                      <button type="button" onClick={() => void fetchStreams()} className="font-medium underline underline-offset-4">
                        Try again
                      </button>
                    </Alert>
                  ) : null}

                  <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
                    <Field label="Selected branch" htmlFor="profile-branch" className="flex-1">
                      <Select
                        id="profile-branch"
                        value={branchValue}
                        onChange={(event) => setBranchValue(event.target.value)}
                        disabled={streamsLoading}
                      >
                        <option value="">{streamsLoading ? 'Loading branches…' : 'No branch selected'}</option>
                        {streams.map((stream) => (
                          <option key={stream._id} value={stream._id}>
                            {stream.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Button
                      type="button"
                      variant="secondary"
                      loading={branchSaving}
                      disabled={streamsLoading || branchValue === (selectedStreamId || '')}
                      onClick={() => void handleBranchSave()}
                    >
                      Save branch
                    </Button>
                  </div>
                  {streamsLoading ? <Skeleton className="mt-4 h-3 w-48" /> : null}
                </section>
              </>
            ) : null}

            {activeTab === 'progress' ? (
              <>
                <section className="border-t border-line pt-8">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl tracking-tight text-ink">Skills</h2>
                      <p className="mt-1 text-sm text-muted">Keep your skill levels current so job match scores stay accurate.</p>
                    </div>
                    <Badge tone="neutral">{skillProgress.length} tracked</Badge>
                  </div>

                  {skillMessage ? (
                    <Alert tone={skillMessage.type} className="mt-5" onDismiss={() => setSkillMessage(null)}>
                      {skillMessage.text}
                    </Alert>
                  ) : null}

                  {skillProgress.length === 0 ? (
                    <EmptyState
                      icon={Target}
                      title="No skills tracked yet"
                      description="Add a skill below, or open a role roadmap to track the skills it requires."
                      className="mt-5 border-0 bg-transparent py-8"
                    />
                  ) : (
                    <ul className="mt-5 divide-y divide-line/70">
                      {skillProgress.map((item) => (
                        <li key={item._id || item.skill} className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="text-sm font-medium text-ink">{item.skill}</span>
                              <Badge tone={levelTone[item.level] || 'neutral'}>{item.level}</Badge>
                            </div>
                            <ProgressBar
                              value={levelPercent[item.level] || 0}
                              tone={item.level === 'Advanced' ? 'success' : item.level === 'Intermediate' ? 'warning' : 'info'}
                              className="mt-2.5 max-w-sm"
                              label={`${item.skill} level`}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <label htmlFor={`skill-level-${item._id || item.skill}`} className="text-xs text-faint">
                              Level
                            </label>
                            <Select
                              id={`skill-level-${item._id || item.skill}`}
                              value={item.level}
                              onChange={(event) => void saveSkillLevel(item.skill, event.target.value)}
                              disabled={skillSaving === item.skill}
                              className="h-9 w-36 py-1.5 text-xs"
                            >
                              {levels.map((level) => (
                                <option key={level} value={level}>
                                  {level}
                                </option>
                              ))}
                            </Select>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form onSubmit={addSkill} className="mt-5 rounded-lg border border-dashed border-line bg-raised/50 p-4">
                    <p className="text-sm font-medium text-ink">Add a skill</p>
                    <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-start">
                      <div className="flex-1">
                        <label htmlFor="new-skill" className="sr-only">
                          Skill name
                        </label>
                        <Input
                          id="new-skill"
                          value={newSkill.skill}
                          onChange={(event) => {
                            setNewSkill((prev) => ({ ...prev, skill: event.target.value }));
                            if (newSkillError) setNewSkillError('');
                          }}
                          placeholder="e.g. React, Data analysis, Public speaking"
                          error={newSkillError}
                          disabled={Boolean(skillSaving)}
                        />
                        {newSkillError ? (
                          <p role="alert" className="mt-1.5 text-xs text-clay">
                            {newSkillError}
                          </p>
                        ) : null}
                      </div>
                      <label htmlFor="new-skill-level" className="sr-only">
                        Skill level
                      </label>
                      <Select
                        id="new-skill-level"
                        value={newSkill.level}
                        onChange={(event) => setNewSkill((prev) => ({ ...prev, level: event.target.value }))}
                        disabled={Boolean(skillSaving)}
                        className="sm:w-40"
                      >
                        {levels.map((level) => (
                          <option key={level} value={level}>
                            {level}
                          </option>
                        ))}
                      </Select>
                      <Button type="submit" variant="secondary" icon={Plus} loading={skillSaving === newSkill.skill.trim() && Boolean(newSkill.skill.trim())}>
                        Add skill
                      </Button>
                    </div>
                  </form>
                </section>

                <section className="border-t border-line pt-8">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl tracking-tight text-ink">Course progress</h2>
                      <p className="mt-1 text-sm text-muted">Courses you have started, with completion tracked from role roadmaps.</p>
                    </div>
                    <Badge tone="neutral">{courseProgress.length} started</Badge>
                  </div>

                  {courseProgress.length === 0 ? (
                    <EmptyState
                      icon={BookOpen}
                      title="No courses started yet"
                      description="Open a specialization or role roadmap to find courses and mark your progress."
                      className="mt-5 border-0 bg-transparent py-8"
                      action={
                        <Button as={Link} to="/dashboard" variant="secondary" size="sm" icon={ArrowRight} className="flex-row-reverse">
                          Explore career paths
                        </Button>
                      }
                    />
                  ) : (
                    <ul className="mt-5 space-y-4">
                      {courseProgress.map((item, index) => {
                        const course = typeof item.course === 'object' ? item.course : null;
                        const title = course?.title || 'Course';
                        const roleId = typeof course?.role === 'object' ? course.role?._id : course?.role;
                        const percentage = Math.round(Number(item.completionPercentage) || 0);
                        return (
                          <li key={item._id || `${title}-${index}`} className="rounded-lg border border-line bg-panel p-4 shadow-soft">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <h3 className="text-sm font-medium text-ink">{title}</h3>
                                <p className="mt-1 text-xs text-faint">
                                  {course?.provider || 'External provider'}
                                  {course?.duration ? ` · ${course.duration}` : ''}
                                  {item.isCompleted ? ' · Completed' : ''}
                                </p>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-2">
                                <span className={cx('tabular text-sm font-medium', item.isCompleted ? 'text-forest' : 'text-ink')}>
                                  {percentage}%
                                </span>
                                {item.isCompleted ? (
                                  <Badge tone="success" icon={CheckCircle2}>
                                    Completed
                                  </Badge>
                                ) : null}
                                {roleId ? (
                                  <Button as={Link} to={`/role/${roleId}`} variant="secondary" size="sm">
                                    {item.isCompleted ? 'Review roadmap' : 'Continue learning'}
                                  </Button>
                                ) : null}
                                {course?.link ? (
                                  <a
                                    href={course.link}
                                    target="_blank"
                                    rel="noreferrer"
                                    aria-label={`Open ${title} course`}
                                    title="Open course"
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-muted transition-colors hover:border-forest/30 hover:text-ink"
                                  >
                                    <ExternalLink size={14} aria-hidden="true" />
                                  </a>
                                ) : null}
                              </div>
                            </div>
                            <ProgressBar
                              value={percentage}
                              tone={item.isCompleted ? 'success' : 'accent'}
                              className="mt-3.5"
                              label={`${title} progress`}
                            />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </>
            ) : null}

            {activeTab === 'security' ? (
              <section className="border-t border-line pt-8">
                <h2 className="font-display text-xl tracking-tight text-ink">Change password</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Use at least 6 characters and include one uppercase letter. You will stay signed in after the change.
                </p>

                {passwordMessage ? (
                  <Alert tone={passwordMessage.type} className="mt-5" onDismiss={() => setPasswordMessage(null)}>
                    {passwordMessage.text}
                  </Alert>
                ) : null}

                <form onSubmit={handlePasswordUpdate} noValidate className="mt-5 max-w-xl space-y-5">
                  <PasswordInput
                    id="current-password"
                    label="Current password"
                    value={passwordData.currentPassword}
                    onChange={(event) => {
                      setPasswordData((prev) => ({ ...prev, currentPassword: event.target.value }));
                      if (passwordErrors.currentPassword) setPasswordErrors((prev) => ({ ...prev, currentPassword: '' }));
                    }}
                    show={showPasswords.current}
                    onToggle={() => setShowPasswords((prev) => ({ ...prev, current: !prev.current }))}
                    autoComplete="current-password"
                    error={passwordErrors.currentPassword}
                  />
                  <PasswordInput
                    id="new-password"
                    label="New password"
                    value={passwordData.newPassword}
                    onChange={(event) => {
                      setPasswordData((prev) => ({ ...prev, newPassword: event.target.value }));
                      if (passwordErrors.newPassword) setPasswordErrors((prev) => ({ ...prev, newPassword: '' }));
                    }}
                    show={showPasswords.next}
                    onToggle={() => setShowPasswords((prev) => ({ ...prev, next: !prev.next }))}
                    autoComplete="new-password"
                    error={passwordErrors.newPassword}
                    hint={passwordErrors.newPassword ? undefined : '6–72 characters with at least one uppercase letter.'}
                  />
                  <PasswordInput
                    id="confirm-password"
                    label="Confirm new password"
                    value={passwordData.confirmPassword}
                    onChange={(event) => {
                      setPasswordData((prev) => ({ ...prev, confirmPassword: event.target.value }));
                      if (passwordErrors.confirmPassword) setPasswordErrors((prev) => ({ ...prev, confirmPassword: '' }));
                    }}
                    show={showPasswords.confirm}
                    onToggle={() => setShowPasswords((prev) => ({ ...prev, confirm: !prev.confirm }))}
                    autoComplete="new-password"
                    error={passwordErrors.confirmPassword}
                  />
                  <Button type="submit" loading={isUpdatingPassword} icon={Lock}>
                    {isUpdatingPassword ? 'Updating…' : 'Update password'}
                  </Button>
                </form>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </PageTransition>
  );
};

export default Profile;
