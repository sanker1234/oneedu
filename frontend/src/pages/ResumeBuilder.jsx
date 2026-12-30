import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  Download,
  Eye,
  FileText,
  Folder,
  GraduationCap,
  Languages,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import API from '../api/axios';
import PageTransition from '../components/PageTransition';
import {
  Alert,
  Button,
  Field,
  Input,
  Skeleton,
  Textarea,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { cx, friendlyError } from '../lib/styles';

const createEmptyResume = () => ({
  personalInfo: {
    fullName: '',
    email: '',
    phone: '',
    address: '',
    linkedin: '',
    github: '',
    website: '',
  },
  summary: '',
  experience: [],
  education: [],
  skills: [],
  certifications: [],
  projects: [],
  languages: [],
});

const asString = (value) => (typeof value === 'string' ? value : '');
const asArray = (value) => (Array.isArray(value) ? value : []);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const normalizeLoadedResume = (value) => {
  const source = isRecord(value) ? value : {};
  const personal = isRecord(source.personalInfo) ? source.personalInfo : {};
  return {
    personalInfo: {
      fullName: asString(personal.fullName),
      email: asString(personal.email),
      phone: asString(personal.phone),
      address: asString(personal.address),
      linkedin: asString(personal.linkedin),
      github: asString(personal.github),
      website: asString(personal.website),
    },
    summary: asString(source.summary),
    experience: asArray(source.experience)
      .filter(isRecord)
      .map((item) => ({
        company: asString(item.company),
        position: asString(item.position),
        location: asString(item.location),
        startDate: asString(item.startDate),
        endDate: asString(item.endDate),
        current: item.current === true,
        description: asString(item.description),
      })),
    education: asArray(source.education)
      .filter(isRecord)
      .map((item) => ({
        institution: asString(item.institution),
        degree: asString(item.degree),
        field: asString(item.field),
        location: asString(item.location),
        startDate: asString(item.startDate),
        endDate: asString(item.endDate),
        current: item.current === true,
        gpa: asString(item.gpa),
      })),
    skills: asArray(source.skills).filter((item) => typeof item === 'string'),
    certifications: asArray(source.certifications)
      .filter(isRecord)
      .map((item) => ({
        name: asString(item.name),
        issuer: asString(item.issuer),
        date: asString(item.date),
        url: asString(item.url),
      })),
    projects: asArray(source.projects)
      .filter(isRecord)
      .map((item) => ({
        name: asString(item.name),
        description: asString(item.description),
        technologies: asArray(item.technologies).filter((tech) => typeof tech === 'string').join(', '),
        url: asString(item.url),
        github: asString(item.github),
      })),
    languages: asArray(source.languages)
      .filter(isRecord)
      .map((item) => ({
        language: asString(item.language),
        proficiency: asString(item.proficiency),
      })),
  };
};

const resumeHasContent = (resume) => {
  const personal = resume.personalInfo;
  const personalHasContent = Object.values(personal).some((value) => value.trim() !== '');
  return (
    personalHasContent ||
    resume.summary.trim() !== '' ||
    resume.experience.length > 0 ||
    resume.education.length > 0 ||
    resume.skills.length > 0 ||
    resume.certifications.length > 0 ||
    resume.projects.length > 0 ||
    resume.languages.length > 0
  );
};

const splitList = (value) => {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

// Converts the editor state into the exact payload shape the API accepts.
const cleanResume = (resume) => {
  const trim = (value) => (typeof value === 'string' ? value.trim() : '');
  const seenSkills = new Set();
  const skills = [];
  for (const raw of resume.skills) {
    const skill = trim(raw);
    if (!skill) continue;
    const key = skill.toLowerCase();
    if (seenSkills.has(key)) continue;
    seenSkills.add(key);
    skills.push(skill);
  }

  return {
    personalInfo: {
      fullName: trim(resume.personalInfo.fullName),
      email: trim(resume.personalInfo.email),
      phone: trim(resume.personalInfo.phone),
      address: trim(resume.personalInfo.address),
      linkedin: trim(resume.personalInfo.linkedin),
      github: trim(resume.personalInfo.github),
      website: trim(resume.personalInfo.website),
    },
    summary: trim(resume.summary),
    experience: resume.experience
      .map((item) => ({
        company: trim(item.company),
        position: trim(item.position),
        location: trim(item.location),
        startDate: trim(item.startDate),
        endDate: item.current ? '' : trim(item.endDate),
        current: Boolean(item.current),
        description: trim(item.description),
      }))
      .filter((item) => item.company || item.position || item.location || item.description),
    education: resume.education
      .map((item) => ({
        institution: trim(item.institution),
        degree: trim(item.degree),
        field: trim(item.field),
        location: trim(item.location),
        startDate: trim(item.startDate),
        endDate: item.current ? '' : trim(item.endDate),
        current: Boolean(item.current),
        gpa: trim(item.gpa),
      }))
      .filter((item) => item.institution || item.degree || item.field || item.location || item.gpa),
    skills,
    certifications: resume.certifications
      .map((item) => ({
        name: trim(item.name),
        issuer: trim(item.issuer),
        date: trim(item.date),
        url: trim(item.url),
      }))
      .filter((item) => item.name || item.issuer || item.url),
    projects: resume.projects
      .map((item) => ({
        name: trim(item.name),
        description: trim(item.description),
        technologies: splitList(item.technologies),
        url: trim(item.url),
        github: trim(item.github),
      }))
      .filter((item) => item.name || item.description || item.url || item.github || item.technologies.length > 0),
    languages: resume.languages
      .map((item) => ({
        language: trim(item.language),
        proficiency: trim(item.proficiency),
      }))
      .filter((item) => item.language || item.proficiency),
  };
};

const URL_PATTERN = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/[^\s]*)?$/i;

const validateResume = (resume) => {
  const errors = {};
  const personal = resume.personalInfo;
  if (!personal.fullName.trim()) errors.fullName = 'Add your full name.';
  const email = personal.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  const urlFields = [
    ['linkedin', 'LinkedIn'],
    ['github', 'GitHub'],
    ['website', 'website'],
  ];
  for (const [field, label] of urlFields) {
    const value = personal[field].trim();
    if (value && !URL_PATTERN.test(value)) {
      errors[field] = `Enter a valid ${label} URL (for example, https://example.com).`;
    }
  }
  return errors;
};

const ensureUrl = (value) => (/^https?:\/\//i.test(value) ? value : `https://${value}`);

const dateRange = (start, end, current) => {
  const right = current ? 'Present' : end;
  return [start, right].filter(Boolean).join(' – ');
};

const buildResumeText = (resume) => {
  const lines = [];
  const push = (line = '') => lines.push(line);
  const { personalInfo: p } = resume;

  push((p.fullName || 'Resume').toUpperCase());
  const contact = [p.email, p.phone, p.address].filter(Boolean).join(' | ');
  if (contact) push(contact);
  const links = [p.linkedin, p.github, p.website].filter(Boolean).join(' | ');
  if (links) push(links);

  if (resume.summary) {
    push();
    push('SUMMARY');
    push(resume.summary);
  }

  if (resume.experience.length > 0) {
    push();
    push('EXPERIENCE');
    resume.experience.forEach((exp) => {
      push();
      if (exp.position) push(exp.position);
      const companyLine = [exp.company, exp.location].filter(Boolean).join(', ');
      if (companyLine) push(companyLine);
      const range = dateRange(exp.startDate, exp.endDate, exp.current);
      if (range) push(range);
      if (exp.description) push(exp.description);
    });
  }

  if (resume.education.length > 0) {
    push();
    push('EDUCATION');
    resume.education.forEach((edu) => {
      push();
      const degreeLine = [edu.degree, edu.field].filter(Boolean).join(' — ');
      if (degreeLine) push(degreeLine);
      const schoolLine = [edu.institution, edu.location].filter(Boolean).join(', ');
      if (schoolLine) push(schoolLine);
      const range = dateRange(edu.startDate, edu.endDate, edu.current);
      if (range) push(range);
      if (edu.gpa) push(`GPA: ${edu.gpa}`);
    });
  }

  if (resume.skills.length > 0) {
    push();
    push('SKILLS');
    push(resume.skills.join(', '));
  }

  if (resume.certifications.length > 0) {
    push();
    push('CERTIFICATIONS');
    resume.certifications.forEach((cert) => {
      const details = [cert.name, cert.issuer, cert.date].filter(Boolean).join(' — ');
      push(details);
      if (cert.url) push(cert.url);
    });
  }

  if (resume.projects.length > 0) {
    push();
    push('PROJECTS');
    resume.projects.forEach((project) => {
      push();
      if (project.name) push(project.name);
      if (project.technologies.length > 0) push(`Technologies: ${project.technologies.join(', ')}`);
      if (project.description) push(project.description);
      const projectLinks = [project.url, project.github].filter(Boolean).join(' | ');
      if (projectLinks) push(projectLinks);
    });
  }

  if (resume.languages.length > 0) {
    push();
    push('LANGUAGES');
    resume.languages.forEach((item) => {
      push([item.language, item.proficiency].filter(Boolean).join(' — '));
    });
  }

  return `${lines.join('\n').trim()}\n`;
};

const ResumeSkeleton = () => (
  <div className="space-y-6" aria-label="Loading resume">
    <Skeleton className="h-10 w-64 max-w-full" />
    <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Skeleton className="h-80 rounded-xl" />
      <Skeleton className="h-[32rem] rounded-xl" />
    </div>
  </div>
);

const SectionTitle = ({ children }) => (
  <h2 className="border-b border-black/15 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5a554d]">
    {children}
  </h2>
);

const Paper = ({ resume }) => {
  const { personalInfo: p } = resume;
  const contact = [p.email, p.phone, p.address].filter(Boolean);
  const links = [
    ['LinkedIn', p.linkedin],
    ['GitHub', p.github],
    ['Website', p.website],
  ].filter(([, value]) => Boolean(value));

  return (
    <article
      className="resume-paper print-area mx-auto w-full max-w-[52rem] rounded-lg border border-line/60 px-6 py-8 shadow-panel sm:px-10 sm:py-11"
      aria-label="Resume preview"
    >
      <header className="border-b-2 border-[#1a1a1a]/80 pb-5">
        <h1 className="font-display text-3xl leading-tight tracking-tight text-[#151515]">
          {p.fullName || 'Your Name'}
        </h1>
        {contact.length > 0 ? (
          <p className="mt-2.5 break-words text-sm leading-relaxed text-[#3a3a3a]">{contact.join(' · ')}</p>
        ) : null}
        {links.length > 0 ? (
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#3a3a3a]">
            {links.map(([label, value]) => (
              <a
                key={label}
                href={ensureUrl(value)}
                target="_blank"
                rel="noreferrer"
                className="break-all underline decoration-forest/50 underline-offset-2 hover:text-forest"
              >
                {label}: {value}
              </a>
            ))}
          </p>
        ) : null}
      </header>

      {resume.summary ? (
        <section className="mt-6">
          <SectionTitle>Professional summary</SectionTitle>
          <p className="mt-2.5 whitespace-pre-line text-pretty text-[13px] leading-relaxed text-[#2c2c2c]">
            {resume.summary}
          </p>
        </section>
      ) : null}

      {resume.experience.length > 0 ? (
        <section className="mt-6">
          <SectionTitle>Experience</SectionTitle>
          <div className="mt-3 space-y-4">
            {resume.experience.map((exp, index) => (
              <div key={`${exp.company}-${exp.position}-${index}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                  <h3 className="text-sm font-semibold text-[#1a1a1a]">{exp.position || 'Role'}</h3>
                  {dateRange(exp.startDate, exp.endDate, exp.current) ? (
                    <span className="text-xs text-[#5a554d]">
                      {dateRange(exp.startDate, exp.endDate, exp.current)}
                    </span>
                  ) : null}
                </div>
                {exp.company || exp.location ? (
                  <p className="text-[13px] text-[#3a3a3a]">{[exp.company, exp.location].filter(Boolean).join(' · ')}</p>
                ) : null}
                {exp.description ? (
                  <p className="mt-1.5 whitespace-pre-line text-pretty text-[13px] leading-relaxed text-[#2c2c2c]">
                    {exp.description}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {resume.education.length > 0 ? (
        <section className="mt-6">
          <SectionTitle>Education</SectionTitle>
          <div className="mt-3 space-y-3.5">
            {resume.education.map((edu, index) => {
              const degreeLine = [edu.degree, edu.field].filter(Boolean).join(', ');
              const range = dateRange(edu.startDate, edu.endDate, edu.current);
              return (
                <div key={`${edu.institution}-${edu.degree}-${index}`}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                    <h3 className="text-sm font-semibold text-[#1a1a1a]">{degreeLine || 'Program'}</h3>
                    {range ? <span className="text-xs text-[#5a554d]">{range}</span> : null}
                  </div>
                  <p className="text-[13px] text-[#3a3a3a]">
                    {[edu.institution, edu.location].filter(Boolean).join(' · ')}
                    {edu.gpa ? `${edu.institution || edu.location ? ' · ' : ''}GPA: ${edu.gpa}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {resume.skills.length > 0 ? (
        <section className="mt-6">
          <SectionTitle>Skills</SectionTitle>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {resume.skills.map((skill) => (
              <span
                key={skill}
                className="rounded border border-black/10 bg-black/[0.045] px-2 py-0.5 text-xs text-[#2c2c2c]"
              >
                {skill}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {resume.projects.length > 0 ? (
        <section className="mt-6">
          <SectionTitle>Projects</SectionTitle>
          <div className="mt-3 space-y-3.5">
            {resume.projects.map((project, index) => (
              <div key={`${project.name}-${index}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                  <h3 className="text-sm font-semibold text-[#1a1a1a]">{project.name || 'Project'}</h3>
                  <span className="flex flex-wrap gap-x-3 text-xs">
                    {project.url ? (
                      <a
                        href={ensureUrl(project.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="break-all text-[#8a4a25] underline underline-offset-2"
                      >
                        Live project
                      </a>
                    ) : null}
                    {project.github ? (
                      <a
                        href={ensureUrl(project.github)}
                        target="_blank"
                        rel="noreferrer"
                        className="break-all text-[#8a4a25] underline underline-offset-2"
                      >
                        Source code
                      </a>
                    ) : null}
                  </span>
                </div>
                {project.technologies.length > 0 ? (
                  <p className="text-xs italic text-[#5a554d]">{project.technologies.join(', ')}</p>
                ) : null}
                {project.description ? (
                  <p className="mt-1 whitespace-pre-line text-pretty text-[13px] leading-relaxed text-[#2c2c2c]">
                    {project.description}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {resume.certifications.length > 0 ? (
        <section className="mt-6">
          <SectionTitle>Certifications</SectionTitle>
          <div className="mt-3 space-y-2">
            {resume.certifications.map((cert, index) => (
              <div key={`${cert.name}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <div>
                  <h3 className="text-sm font-semibold text-[#1a1a1a]">{cert.name || 'Certification'}</h3>
                  <p className="text-[13px] text-[#3a3a3a]">{[cert.issuer, cert.date].filter(Boolean).join(' · ')}</p>
                </div>
                {cert.url ? (
                  <a
                    href={ensureUrl(cert.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-xs text-[#8a4a25] underline underline-offset-2"
                  >
                    Verify credential
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {resume.languages.length > 0 ? (
        <section className="mt-6">
          <SectionTitle>Languages</SectionTitle>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {resume.languages.map((item, index) => (
              <li key={`${item.language}-${index}`} className="text-[13px] text-[#2c2c2c]">
                <span className="font-medium">{item.language || 'Language'}</span>
                {item.proficiency ? ` — ${item.proficiency}` : ''}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {!resume.summary &&
      resume.experience.length === 0 &&
      resume.education.length === 0 &&
      resume.skills.length === 0 &&
      resume.projects.length === 0 &&
      resume.certifications.length === 0 &&
      resume.languages.length === 0 ? (
        <p className="mt-8 text-sm text-[#5a554d]">
          Add your summary, experience, education and skills in the editor and they will appear here.
        </p>
      ) : null}
    </article>
  );
};

const ResumeBuilder = () => {
  const { user } = useAuth();
  const [resume, setResume] = useState(createEmptyResume);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(true);
  const [activeSection, setActiveSection] = useState('personal');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [printPending, setPrintPending] = useState(false);

  const fetchResume = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data } = await API.get('/user/resume');
      const loaded = normalizeLoadedResume(data?.data);
      const hasContent = resumeHasContent(loaded);
      if (!hasContent) {
        loaded.personalInfo.fullName = loaded.personalInfo.fullName || user?.name || '';
        loaded.personalInfo.email = loaded.personalInfo.email || user?.email || '';
      }
      setResume(loaded);
      setEditing(!hasContent);
      setActiveSection('personal');
      setErrors({});
    } catch (err) {
      const fallback = createEmptyResume();
      fallback.personalInfo.fullName = user?.name || '';
      fallback.personalInfo.email = user?.email || '';
      setResume(fallback);
      setEditing(true);
      setLoadError(
        friendlyError(err, 'Could not load your saved resume. You can keep editing and try saving again.')
      );
    } finally {
      setLoading(false);
    }
  }, [user?.name, user?.email]);

  useEffect(() => {
    void fetchResume();
  }, [fetchResume]);

  useEffect(() => {
    if (!printPending || editing || loading) return undefined;
    const timer = setTimeout(() => {
      setPrintPending(false);
      window.print();
    }, 120);
    return () => clearTimeout(timer);
  }, [printPending, editing, loading]);

  const preview = useMemo(() => cleanResume(resume), [resume]);

  const sections = useMemo(
    () => [
      { id: 'personal', label: 'Personal info', icon: User },
      { id: 'summary', label: 'Summary', icon: FileText },
      { id: 'experience', label: 'Experience', icon: Briefcase, count: resume.experience.length },
      { id: 'education', label: 'Education', icon: GraduationCap, count: resume.education.length },
      { id: 'skills', label: 'Skills', icon: Wrench, count: preview.skills.length },
      { id: 'certifications', label: 'Certifications', icon: Award, count: resume.certifications.length },
      { id: 'projects', label: 'Projects', icon: Folder, count: resume.projects.length },
      { id: 'languages', label: 'Languages', icon: Languages, count: resume.languages.length },
    ],
    [resume.experience.length, resume.education.length, resume.certifications.length, resume.projects.length, resume.languages.length, preview.skills.length]
  );

  const activeIndex = Math.max(
    0,
    sections.findIndex((section) => section.id === activeSection)
  );

  const updatePersonal = (field, value) => {
    setResume((prev) => ({ ...prev, personalInfo: { ...prev.personalInfo, [field]: value } }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
    if (message?.type === 'error') setMessage(null);
  };

  const updateSummary = (value) => {
    setResume((prev) => ({ ...prev, summary: value }));
  };

  const addItem = (collection, template) => {
    setResume((prev) => ({ ...prev, [collection]: [...prev[collection], template] }));
    setMessage(null);
  };

  const updateItem = (collection, index, field, value) => {
    setResume((prev) => ({
      ...prev,
      [collection]: prev[collection].map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item
      ),
    }));
  };

  const removeItem = (collection, index) => {
    setResume((prev) => ({
      ...prev,
      [collection]: prev[collection].filter((_, itemIndex) => itemIndex !== index),
    }));
    setMessage(null);
  };

  const handleSave = async () => {
    setMessage(null);
    const nextErrors = validateResume(resume);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setActiveSection('personal');
      setMessage({ type: 'error', text: 'Please fix the highlighted fields before saving your resume.' });
      return;
    }

    setSaving(true);
    try {
      const payload = cleanResume(resume);
      const { data } = await API.post('/user/resume', payload);
      const saved = normalizeLoadedResume(data?.data || payload);
      setResume(saved);
      setEditing(false);
      setErrors({});
      setMessage({ type: 'success', text: 'Resume saved successfully. You can export or print it any time.' });
    } catch (err) {
      setMessage({
        type: 'error',
        text: friendlyError(err, 'Failed to save your resume. Please try again.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const cleaned = cleanResume(resume);
    const blob = new Blob([buildResumeText(cleaned)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName =
      cleaned.personalInfo.fullName.replace(/\s+/g, '_').replace(/[^A-Za-z0-9_-]/g, '') || 'Resume';
    link.href = url;
    link.download = `${safeName}_Resume.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    setEditing(false);
    setPrintPending(true);
  };

  if (loading) {
    return (
      <PageTransition>
        <div className="no-print mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <ResumeSkeleton />
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="no-print space-y-4">
          <header className="flex flex-col gap-5 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-forest">Resume</p>
              <h1 className="mt-3 font-display text-[2rem] font-semibold leading-[1.06] tracking-tight text-ink sm:text-[2.4rem]">
                {editing ? 'Build your resume.' : 'Your resume.'}
              </h1>
              <p className="mt-3 text-pretty text-sm leading-relaxed text-muted">
                {editing
                  ? 'Work through each section in order. Changes stay in this browser until you save them to your profile.'
                  : 'This is the copy employers receive. Save it to your profile, export a text version or print a clean PDF.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {editing ? (
                <>
                  <Button loading={saving} icon={Save} onClick={() => void handleSave()}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </Button>
                  <Button variant="secondary" icon={Eye} onClick={() => setEditing(false)}>
                    Preview
                  </Button>
                  <Button variant="secondary" icon={Download} onClick={handleExport}>
                    Export .txt
                  </Button>
                  <Button variant="secondary" icon={Printer} onClick={handlePrint}>
                    Print / PDF
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    icon={Pencil}
                    onClick={() => {
                      setEditing(true);
                      setActiveSection('personal');
                    }}
                  >
                    Edit resume
                  </Button>
                  <Button variant="secondary" icon={Download} onClick={handleExport}>
                    Export .txt
                  </Button>
                  <Button variant="secondary" icon={Printer} onClick={handlePrint}>
                    Print / PDF
                  </Button>
                </>
              )}
            </div>
          </header>

          {loadError ? (
            <Alert tone="warning" onDismiss={() => setLoadError('')}>
              {loadError}{' '}
              <button
                type="button"
                onClick={() => void fetchResume()}
                className="inline-flex items-center gap-1 font-medium underline underline-offset-4 hover:text-ink"
              >
                <RefreshCw size={12} aria-hidden="true" /> Try loading again
              </button>
            </Alert>
          ) : null}

          {message ? (
            <Alert tone={message.type} onDismiss={() => setMessage(null)}>
              {message.text}
            </Alert>
          ) : null}
        </div>

        {editing ? (
          <div className="no-print grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
            <nav aria-label="Resume sections" className="lg:sticky lg:top-6 lg:self-start">
              <div className="flex gap-1.5 overflow-x-auto border-y border-line py-1 lg:flex-col lg:border-y-0 lg:border-l lg:py-0">
                {sections.map(({ id, label, icon: Icon, count }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveSection(id)}
                    aria-current={activeSection === id ? 'true' : undefined}
                    className={cx(
                      'inline-flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-[13px] font-medium transition-colors lg:w-full',
                      activeSection === id
                        ? 'border-l-2 border-forest bg-forest/[0.06] text-forest'
                        : 'text-muted hover:bg-ink/[0.04] hover:text-ink'
                    )}
                  >
                    <Icon size={15} className="shrink-0" aria-hidden="true" />
                    <span className="flex-1 whitespace-nowrap">{label}</span>
                    {typeof count === 'number' ? (
                      <span className="tabular rounded-md border border-line bg-canvas/60 px-1.5 py-0.5 text-[10px] text-muted">
                        {count}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
              <p className="mt-3 hidden rounded-md border border-line bg-raised/50 p-3.5 text-xs leading-relaxed text-faint lg:block">
                Your changes stay in this browser until you choose <span className="font-medium text-ink">Save changes</span>.
              </p>
            </nav>

            <section className="min-w-0 border-t border-line pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">
                    {sections[activeIndex]?.label}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted">
                    {activeSection === 'personal' && 'Your name and contact details, shown at the top of your resume.'}
                    {activeSection === 'summary' && 'A short professional statement that frames your strengths and direction.'}
                    {activeSection === 'experience' && 'Internships, part-time roles, freelance work and full-time positions.'}
                    {activeSection === 'education' && 'Degrees, diplomas and programs, most recent first.'}
                    {activeSection === 'skills' && 'Technical and transferable skills, separated into individual entries.'}
                    {activeSection === 'certifications' && 'Credentials you have earned or are actively pursuing.'}
                    {activeSection === 'projects' && 'Portfolio pieces, capstones and side projects that show your work.'}
                    {activeSection === 'languages' && 'Spoken or written languages and your proficiency in each.'}
                  </p>
                </div>
              </div>

              <div className="mt-6">
                {activeSection === 'personal' ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Full name" htmlFor="resume-full-name" error={errors.fullName}>
                      <Input
                        id="resume-full-name"
                        value={resume.personalInfo.fullName}
                        onChange={(event) => updatePersonal('fullName', event.target.value)}
                        autoComplete="name"
                        placeholder="e.g. Ananya Sharma"
                        error={errors.fullName}
                        required
                      />
                    </Field>
                    <Field label="Email" htmlFor="resume-email" error={errors.email}>
                      <Input
                        id="resume-email"
                        type="email"
                        value={resume.personalInfo.email}
                        onChange={(event) => updatePersonal('email', event.target.value)}
                        autoComplete="email"
                        placeholder="you@example.com"
                        error={errors.email}
                      />
                    </Field>
                    <Field label="Phone" htmlFor="resume-phone" optional>
                      <Input
                        id="resume-phone"
                        type="tel"
                        value={resume.personalInfo.phone}
                        onChange={(event) => updatePersonal('phone', event.target.value)}
                        autoComplete="tel"
                        placeholder="+91 98765 43210"
                      />
                    </Field>
                    <Field label="Address or location" htmlFor="resume-address" optional>
                      <Input
                        id="resume-address"
                        value={resume.personalInfo.address}
                        onChange={(event) => updatePersonal('address', event.target.value)}
                        autoComplete="address-level2"
                        placeholder="Hyderabad, India"
                      />
                    </Field>
                    <Field label="LinkedIn URL" htmlFor="resume-linkedin" optional error={errors.linkedin}>
                      <Input
                        id="resume-linkedin"
                        inputMode="url"
                        value={resume.personalInfo.linkedin}
                        onChange={(event) => updatePersonal('linkedin', event.target.value)}
                        placeholder="linkedin.com/in/your-name"
                        error={errors.linkedin}
                      />
                    </Field>
                    <Field label="GitHub URL" htmlFor="resume-github" optional error={errors.github}>
                      <Input
                        id="resume-github"
                        inputMode="url"
                        value={resume.personalInfo.github}
                        onChange={(event) => updatePersonal('github', event.target.value)}
                        placeholder="github.com/your-name"
                        error={errors.github}
                      />
                    </Field>
                    <Field
                      label="Portfolio or website"
                      htmlFor="resume-website"
                      optional
                      error={errors.website}
                      className="sm:col-span-2"
                    >
                      <Input
                        id="resume-website"
                        inputMode="url"
                        value={resume.personalInfo.website}
                        onChange={(event) => updatePersonal('website', event.target.value)}
                        placeholder="yourportfolio.com"
                        error={errors.website}
                      />
                    </Field>
                  </div>
                ) : null}

                {activeSection === 'summary' ? (
                  <Field
                    label="Professional summary"
                    htmlFor="resume-summary"
                    hint="Two to four sentences work well: who you are, what you do best and the kind of role you are aiming for."
                  >
                    <Textarea
                      id="resume-summary"
                      rows={6}
                      value={resume.summary}
                      onChange={(event) => updateSummary(event.target.value)}
                      placeholder="e.g. Final-year computer science student focused on frontend engineering, with hands-on experience building accessible React applications and a growing interest in design systems."
                    />
                  </Field>
                ) : null}

                {activeSection === 'experience' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        {resume.experience.length === 0
                          ? 'No work experience added yet.'
                          : `${resume.experience.length} ${resume.experience.length === 1 ? 'role' : 'roles'} added.`}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() =>
                          addItem('experience', {
                            company: '',
                            position: '',
                            location: '',
                            startDate: '',
                            endDate: '',
                            current: false,
                            description: '',
                          })
                        }
                      >
                        Add role
                      </Button>
                    </div>

                    {resume.experience.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/30 px-4 py-6 text-sm leading-relaxed text-muted">
                        Add an internship, part-time role, freelance project or full-time position. You can leave optional
                        fields blank.
                      </div>
                    ) : (
                      resume.experience.map((exp, index) => (
                        <div key={index} className="space-y-4 rounded-lg border border-line bg-canvas/50 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-medium text-ink">Experience {index + 1}</h3>
                            <button
                              type="button"
                              onClick={() => removeItem('experience', index)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-clay/25 text-clay transition-colors hover:bg-clay/15"
                              aria-label={`Remove experience ${index + 1}`}
                              title="Remove experience"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Job title" htmlFor={`exp-position-${index}`}>
                              <Input
                                id={`exp-position-${index}`}
                                value={exp.position}
                                onChange={(event) => updateItem('experience', index, 'position', event.target.value)}
                                placeholder="e.g. Frontend Developer Intern"
                              />
                            </Field>
                            <Field label="Company or organization" htmlFor={`exp-company-${index}`}>
                              <Input
                                id={`exp-company-${index}`}
                                value={exp.company}
                                onChange={(event) => updateItem('experience', index, 'company', event.target.value)}
                                placeholder="e.g. Acme Labs"
                              />
                            </Field>
                            <Field label="Location" htmlFor={`exp-location-${index}`} optional>
                              <Input
                                id={`exp-location-${index}`}
                                value={exp.location}
                                onChange={(event) => updateItem('experience', index, 'location', event.target.value)}
                                placeholder="e.g. Remote or Bengaluru"
                              />
                            </Field>
                            <div className="grid grid-cols-2 gap-3">
                              <Field label="Start date" htmlFor={`exp-start-${index}`} optional>
                                <Input
                                  id={`exp-start-${index}`}
                                  value={exp.startDate}
                                  onChange={(event) => updateItem('experience', index, 'startDate', event.target.value)}
                                  placeholder="Jan 2025"
                                />
                              </Field>
                              <Field label="End date" htmlFor={`exp-end-${index}`} optional>
                                <Input
                                  id={`exp-end-${index}`}
                                  value={exp.current ? '' : exp.endDate}
                                  onChange={(event) => updateItem('experience', index, 'endDate', event.target.value)}
                                  placeholder="Present"
                                  disabled={Boolean(exp.current)}
                                />
                              </Field>
                            </div>
                          </div>
                          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-muted">
                            <input
                              type="checkbox"
                              checked={Boolean(exp.current)}
                              onChange={(event) => updateItem('experience', index, 'current', event.target.checked)}
                              className="h-4 w-4 accent-forest"
                            />
                            I currently work here
                          </label>
                          <Field
                            label="Description and achievements"
                            htmlFor={`exp-description-${index}`}
                            optional
                            hint="Use short lines or bullet points. Focus on what you built, improved or learned."
                          >
                            <Textarea
                              id={`exp-description-${index}`}
                              rows={4}
                              value={exp.description}
                              onChange={(event) => updateItem('experience', index, 'description', event.target.value)}
                              placeholder={'Built reusable React components for the student dashboard.\nReduced page load time by 30% through code splitting.'}
                            />
                          </Field>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}

                {activeSection === 'education' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        {resume.education.length === 0
                          ? 'No education added yet.'
                          : `${resume.education.length} ${resume.education.length === 1 ? 'program' : 'programs'} added.`}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() =>
                          addItem('education', {
                            institution: '',
                            degree: '',
                            field: '',
                            location: '',
                            startDate: '',
                            endDate: '',
                            current: false,
                            gpa: '',
                          })
                        }
                      >
                        Add education
                      </Button>
                    </div>

                    {resume.education.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/30 px-4 py-6 text-sm leading-relaxed text-muted">
                        Add your degree, diploma or current program so employers can see your academic background.
                      </div>
                    ) : (
                      resume.education.map((edu, index) => (
                        <div key={index} className="space-y-4 rounded-lg border border-line bg-canvas/50 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-medium text-ink">Education {index + 1}</h3>
                            <button
                              type="button"
                              onClick={() => removeItem('education', index)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-clay/25 text-clay transition-colors hover:bg-clay/15"
                              aria-label={`Remove education ${index + 1}`}
                              title="Remove education"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Institution" htmlFor={`edu-institution-${index}`}>
                              <Input
                                id={`edu-institution-${index}`}
                                value={edu.institution}
                                onChange={(event) => updateItem('education', index, 'institution', event.target.value)}
                                placeholder="e.g. Osmania University"
                              />
                            </Field>
                            <Field label="Degree or program" htmlFor={`edu-degree-${index}`}>
                              <Input
                                id={`edu-degree-${index}`}
                                value={edu.degree}
                                onChange={(event) => updateItem('education', index, 'degree', event.target.value)}
                                placeholder="e.g. B.Tech"
                              />
                            </Field>
                            <Field label="Field of study" htmlFor={`edu-field-${index}`} optional>
                              <Input
                                id={`edu-field-${index}`}
                                value={edu.field}
                                onChange={(event) => updateItem('education', index, 'field', event.target.value)}
                                placeholder="e.g. Computer Science"
                              />
                            </Field>
                            <Field label="Location" htmlFor={`edu-location-${index}`} optional>
                              <Input
                                id={`edu-location-${index}`}
                                value={edu.location}
                                onChange={(event) => updateItem('education', index, 'location', event.target.value)}
                                placeholder="e.g. Hyderabad"
                              />
                            </Field>
                            <div className="grid grid-cols-2 gap-3">
                              <Field label="Start date" htmlFor={`edu-start-${index}`} optional>
                                <Input
                                  id={`edu-start-${index}`}
                                  value={edu.startDate}
                                  onChange={(event) => updateItem('education', index, 'startDate', event.target.value)}
                                  placeholder="Aug 2022"
                                />
                              </Field>
                              <Field label="End date" htmlFor={`edu-end-${index}`} optional>
                                <Input
                                  id={`edu-end-${index}`}
                                  value={edu.current ? '' : edu.endDate}
                                  onChange={(event) => updateItem('education', index, 'endDate', event.target.value)}
                                  placeholder="May 2026"
                                  disabled={Boolean(edu.current)}
                                />
                              </Field>
                            </div>
                            <Field label="GPA or grade" htmlFor={`edu-gpa-${index}`} optional>
                              <Input
                                id={`edu-gpa-${index}`}
                                value={edu.gpa}
                                onChange={(event) => updateItem('education', index, 'gpa', event.target.value)}
                                placeholder="e.g. 8.6 / 10"
                              />
                            </Field>
                          </div>
                          <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm text-muted">
                            <input
                              type="checkbox"
                              checked={Boolean(edu.current)}
                              onChange={(event) => updateItem('education', index, 'current', event.target.checked)}
                              className="h-4 w-4 accent-forest"
                            />
                            I am currently studying here
                          </label>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}

                {activeSection === 'skills' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        {preview.skills.length === 0
                          ? 'No skills added yet.'
                          : `${preview.skills.length} ${preview.skills.length === 1 ? 'skill' : 'skills'} listed.`}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() => setResume((prev) => ({ ...prev, skills: [...prev.skills, ''] }))}
                      >
                        Add skill
                      </Button>
                    </div>

                    {resume.skills.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/30 px-4 py-6 text-sm leading-relaxed text-muted">
                        Add the tools, languages and strengths you want employers to notice. Each skill appears as its own
                        entry on the resume.
                      </div>
                    ) : (
                      <ul className="space-y-2.5">
                        {resume.skills.map((skill, index) => (
                          <li key={index} className="flex items-center gap-2.5">
                            <label htmlFor={`resume-skill-${index}`} className="sr-only">
                              Skill {index + 1}
                            </label>
                            <Input
                              id={`resume-skill-${index}`}
                              value={skill}
                              onChange={(event) =>
                                setResume((prev) => ({
                                  ...prev,
                                  skills: prev.skills.map((item, itemIndex) =>
                                    itemIndex === index ? event.target.value : item
                                  ),
                                }))
                              }
                              placeholder="e.g. React, SQL, public speaking"
                              className="max-w-md"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setResume((prev) => ({
                                  ...prev,
                                  skills: prev.skills.filter((_, itemIndex) => itemIndex !== index),
                                }))
                              }
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-clay/25 text-clay transition-colors hover:bg-clay/15"
                              aria-label={`Remove skill ${index + 1}`}
                              title="Remove skill"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}

                {activeSection === 'certifications' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        {resume.certifications.length === 0
                          ? 'No certifications added yet.'
                          : `${resume.certifications.length} ${
                              resume.certifications.length === 1 ? 'certification' : 'certifications'
                            } added.`}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() => addItem('certifications', { name: '', issuer: '', date: '', url: '' })}
                      >
                        Add certification
                      </Button>
                    </div>

                    {resume.certifications.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/30 px-4 py-6 text-sm leading-relaxed text-muted">
                        Add certifications you have earned or are working toward, along with a verification link if one
                        exists.
                      </div>
                    ) : (
                      resume.certifications.map((cert, index) => (
                        <div key={index} className="space-y-4 rounded-lg border border-line bg-canvas/50 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-medium text-ink">Certification {index + 1}</h3>
                            <button
                              type="button"
                              onClick={() => removeItem('certifications', index)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-clay/25 text-clay transition-colors hover:bg-clay/15"
                              aria-label={`Remove certification ${index + 1}`}
                              title="Remove certification"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Certification name" htmlFor={`cert-name-${index}`}>
                              <Input
                                id={`cert-name-${index}`}
                                value={cert.name}
                                onChange={(event) => updateItem('certifications', index, 'name', event.target.value)}
                                placeholder="e.g. AWS Cloud Practitioner"
                              />
                            </Field>
                            <Field label="Issuing organization" htmlFor={`cert-issuer-${index}`}>
                              <Input
                                id={`cert-issuer-${index}`}
                                value={cert.issuer}
                                onChange={(event) => updateItem('certifications', index, 'issuer', event.target.value)}
                                placeholder="e.g. Amazon Web Services"
                              />
                            </Field>
                            <Field label="Date" htmlFor={`cert-date-${index}`} optional>
                              <Input
                                id={`cert-date-${index}`}
                                value={cert.date}
                                onChange={(event) => updateItem('certifications', index, 'date', event.target.value)}
                                placeholder="e.g. Mar 2025"
                              />
                            </Field>
                            <Field label="Credential URL" htmlFor={`cert-url-${index}`} optional>
                              <Input
                                id={`cert-url-${index}`}
                                inputMode="url"
                                value={cert.url}
                                onChange={(event) => updateItem('certifications', index, 'url', event.target.value)}
                                placeholder="https://"
                              />
                            </Field>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}

                {activeSection === 'projects' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        {resume.projects.length === 0
                          ? 'No projects added yet.'
                          : `${resume.projects.length} ${resume.projects.length === 1 ? 'project' : 'projects'} added.`}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() =>
                          addItem('projects', { name: '', description: '', technologies: '', url: '', github: '' })
                        }
                      >
                        Add project
                      </Button>
                    </div>

                    {resume.projects.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/30 px-4 py-6 text-sm leading-relaxed text-muted">
                        Showcase academic, personal or open-source projects. Link a live demo or source repository where
                        available.
                      </div>
                    ) : (
                      resume.projects.map((project, index) => (
                        <div key={index} className="space-y-4 rounded-lg border border-line bg-canvas/50 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-medium text-ink">Project {index + 1}</h3>
                            <button
                              type="button"
                              onClick={() => removeItem('projects', index)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-clay/25 text-clay transition-colors hover:bg-clay/15"
                              aria-label={`Remove project ${index + 1}`}
                              title="Remove project"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Project name" htmlFor={`project-name-${index}`}>
                              <Input
                                id={`project-name-${index}`}
                                value={project.name}
                                onChange={(event) => updateItem('projects', index, 'name', event.target.value)}
                                placeholder="e.g. OneEdu career platform"
                              />
                            </Field>
                            <Field
                              label="Technologies"
                              htmlFor={`project-tech-${index}`}
                              optional
                              hint="Separate each technology with a comma."
                            >
                              <Input
                                id={`project-tech-${index}`}
                                value={project.technologies}
                                onChange={(event) => updateItem('projects', index, 'technologies', event.target.value)}
                                placeholder="React, Node.js, MongoDB"
                              />
                            </Field>
                            <Field label="Live URL" htmlFor={`project-url-${index}`} optional>
                              <Input
                                id={`project-url-${index}`}
                                inputMode="url"
                                value={project.url}
                                onChange={(event) => updateItem('projects', index, 'url', event.target.value)}
                                placeholder="https://"
                              />
                            </Field>
                            <Field label="Source code URL" htmlFor={`project-github-${index}`} optional>
                              <Input
                                id={`project-github-${index}`}
                                inputMode="url"
                                value={project.github}
                                onChange={(event) => updateItem('projects', index, 'github', event.target.value)}
                                placeholder="https://github.com/..."
                              />
                            </Field>
                          </div>
                          <Field label="Description" htmlFor={`project-description-${index}`} optional>
                            <Textarea
                              id={`project-description-${index}`}
                              rows={3}
                              value={project.description}
                              onChange={(event) => updateItem('projects', index, 'description', event.target.value)}
                              placeholder="What the project does, the problem it solves and what you contributed."
                            />
                          </Field>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}

                {activeSection === 'languages' ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        {resume.languages.length === 0
                          ? 'No languages added yet.'
                          : `${resume.languages.length} ${resume.languages.length === 1 ? 'language' : 'languages'} added.`}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Plus}
                        onClick={() => addItem('languages', { language: '', proficiency: '' })}
                      >
                        Add language
                      </Button>
                    </div>

                    {resume.languages.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-line bg-canvas/30 px-4 py-6 text-sm leading-relaxed text-muted">
                        List the languages you speak or write and how comfortable you are with each.
                      </div>
                    ) : (
                      resume.languages.map((item, index) => (
                        <div key={index} className="rounded-lg border border-line bg-canvas/50 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <h3 className="text-sm font-medium text-ink">Language {index + 1}</h3>
                            <button
                              type="button"
                              onClick={() => removeItem('languages', index)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-clay/25 text-clay transition-colors hover:bg-clay/15"
                              aria-label={`Remove language ${index + 1}`}
                              title="Remove language"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="mt-4 grid gap-4 sm:grid-cols-2">
                            <Field label="Language" htmlFor={`language-name-${index}`}>
                              <Input
                                id={`language-name-${index}`}
                                value={item.language}
                                onChange={(event) => updateItem('languages', index, 'language', event.target.value)}
                                placeholder="e.g. English"
                              />
                            </Field>
                            <Field label="Proficiency" htmlFor={`language-level-${index}`} optional>
                              <Input
                                id={`language-level-${index}`}
                                value={item.proficiency}
                                onChange={(event) => updateItem('languages', index, 'proficiency', event.target.value)}
                                placeholder="e.g. Native or professional working proficiency"
                              />
                            </Field>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-5">
                <p className="text-xs text-faint">
                  Section {activeIndex + 1} of {sections.length}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveSection(sections[activeIndex - 1]?.id || 'personal')}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={activeIndex === sections.length - 1}
                    onClick={() => setActiveSection(sections[activeIndex + 1]?.id || activeSection)}
                  >
                    Next
                  </Button>
                  <Button size="sm" loading={saving} icon={Save} onClick={() => void handleSave()}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </Button>
                </div>
              </div>
            </section>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="no-print text-sm text-muted">
              This preview reflects the current content in the editor. Use Save changes to store it on your profile,
              then Print / PDF or Export .txt for a copy.
            </p>
            <div className="overflow-x-auto rounded-card border border-line bg-raised/50 p-3 sm:p-6">
              <Paper resume={preview} />
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
};

export default ResumeBuilder;
