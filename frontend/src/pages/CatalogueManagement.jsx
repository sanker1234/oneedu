import { useEffect, useState } from 'react';
import API from '../api/axios';
import { BookOpen, Briefcase, Check, Edit, Layers3, Loader2, Plus, Search, ShieldCheck, Trash2, Users } from 'lucide-react';

const sections = [
  { id: 'streams', label: 'Branches', icon: Layers3 },
  { id: 'substreams', label: 'Specializations', icon: Layers3 },
  { id: 'roles', label: 'Career Roles', icon: Briefcase },
  { id: 'courses', label: 'Courses & Resources', icon: BookOpen },
  { id: 'certifications', label: 'Certifications', icon: ShieldCheck },
  { id: 'jobs', label: 'Jobs', icon: Users },
  { id: 'audit', label: 'Change Log', icon: Check }
];

const endpoints = {
  streams: '/admin/streams',
  substreams: '/admin/substreams',
  roles: '/admin/roles',
  courses: '/admin/courses',
  certifications: '/admin/certifications',
  jobs: '/admin/jobs',
  audit: '/admin/catalog-audit-logs'
};

const singularLabels = {
  streams: 'branch',
  substreams: 'specialization',
  roles: 'role',
  courses: 'course',
  certifications: 'certification',
  jobs: 'job'
};

const emptyForm = section => {
  const base = { isActive: true };
  if (section === 'streams') return { ...base, name: '', description: '' };
  if (section === 'substreams') return { ...base, name: '', description: '', stream: '', skills: [] };
  if (section === 'roles') return { ...base, title: '', description: '', subDomain: '', requiredSkills: [], preferredSkills: [], careerInfo: { summary: '' } };
  if (section === 'courses') return {
    ...base, title: '', description: '', skill: '', skillsCovered: [], provider: '', type: 'Free', amount: '',
    currency: '', duration: '', level: 'Beginner', link: '', stream: '', subDomain: '', role: '',
    resourceLinks: [], certificateLinks: [], videoLinks: [], externalMetadata: { providerId: '', providerUrl: '', source: '' }, lastVerifiedAt: ''
  };
  if (section === 'certifications') return {
    ...base, name: '', issuer: '', examName: '', examCode: '', examUrl: '', officialUrl: '', amount: '', currency: '',
    difficulty: '', subDomain: '', roles: [], verificationStatus: 'unverified', lastVerifiedAt: ''
  };
  if (section === 'jobs') return {
    ...base, company: '', title: '', role: '', requirements: [], preferredSkills: [], salaryRange: '', currency: '',
    location: '', link: '', description: '', expiresAt: '', source: '', externalId: '', lastVerifiedAt: ''
  };
  return base;
};

const idOf = value => value && typeof value === 'object' ? value._id : value || '';
const toCsv = values => (Array.isArray(values) ? values.map(value => typeof value === 'string' ? value : value.name).filter(Boolean).join(', ') : '');
const splitCsv = value => value.split(',').map(item => item.trim()).filter(Boolean);
const skillSpecsToText = values => (Array.isArray(values) ? values.map(item => `${item.name}|${item.weight ?? 1}|${item.importance || 'high'}`).join(', ') : '');
const parseSkillSpecs = (value, defaultWeight = 1, defaultImportance = 'high') => splitCsv(value).map(spec => {
  const [name, rawWeight, rawImportance] = spec.split('|').map(part => part.trim());
  const parsedWeight = rawWeight ? Number(rawWeight) : defaultWeight;
  const importance = ['low', 'medium', 'high', 'critical'].includes(rawImportance) ? rawImportance : defaultImportance;
  return { name, weight: Number.isFinite(parsedWeight) && parsedWeight >= 0 && parsedWeight <= 1 ? parsedWeight : defaultWeight, importance };
});
const dateInput = value => value ? new Date(value).toISOString().slice(0, 10) : '';
const newLinkDraft = kind => {
  if (kind === 'video') return { title: '', url: '', provider: 'YouTube', skill: '', needsReview: true, isVerified: false, lastVerifiedAt: '' };
  if (kind === 'certificate') return { label: '', url: '', type: 'Free', amount: '', currency: '', needsReview: true, isVerified: false, lastVerifiedAt: '' };
  return { label: '', url: '', provider: '', skill: '', type: 'Free', amount: '', currency: '', needsReview: true, isVerified: false, lastVerifiedAt: '' };
};

const toForm = (section, record) => {
  const form = { ...emptyForm(section), ...record, isActive: record.isActive !== false };
  if (section === 'substreams') form.stream = idOf(record.stream);
  if (section === 'roles') {
    form.subDomain = idOf(record.subDomain);
    form.requiredSkillsText = skillSpecsToText(record.requiredSkills?.length ? record.requiredSkills : (record.skills || []).map(name => ({ name })));
    form.preferredSkillsText = skillSpecsToText(record.preferredSkills);
    form.careerInfoSummary = record.careerInfo?.summary || '';
    form.careerInfoResponsibilities = toCsv(record.careerInfo?.responsibilities);
    form.careerInfoWorkEnvironment = record.careerInfo?.workEnvironment || '';
    form.careerInfoOutlook = record.careerInfo?.outlook || '';
  }
  if (section === 'courses') {
    form.stream = idOf(record.stream);
    form.subDomain = idOf(record.subDomain);
    form.role = idOf(record.role);
    form.skillsCoveredText = toCsv(record.skillsCovered?.length ? record.skillsCovered : [record.skill]);
    form.amount = record.amount ?? '';
    form.lastVerifiedAt = dateInput(record.lastVerifiedAt);
    form.externalMetadata = {
      providerId: record.externalMetadata?.providerId || '',
      providerUrl: record.externalMetadata?.providerUrl || '',
      source: record.externalMetadata?.source || '',
      additional: record.externalMetadata?.additional
    };
  }
  if (section === 'certifications') {
    form.subDomain = idOf(record.subDomain);
    form.roles = (record.roles || []).map(idOf);
    form.amount = record.amount ?? '';
    form.lastVerifiedAt = dateInput(record.lastVerifiedAt);
  }
  if (section === 'jobs') {
    form.role = idOf(record.role);
    form.requirementsText = toCsv(record.requirements);
    form.preferredSkillsText = toCsv(record.preferredSkills);
    form.expiresAt = dateInput(record.expiresAt);
    form.lastVerifiedAt = dateInput(record.lastVerifiedAt);
  }
  return form;
};

const makePayload = (section, form) => {
  if (section === 'substreams') return { ...form, skills: splitCsv(form.skillsText || '') };
  if (section === 'roles') {
    const requiredSkills = parseSkillSpecs(form.requiredSkillsText || '');
    const preferredSkills = parseSkillSpecs(form.preferredSkillsText || '', 0.5, 'medium');
    const careerInfo = {
      ...form.careerInfo,
      summary: form.careerInfoSummary || '',
      responsibilities: splitCsv(form.careerInfoResponsibilities || ''),
      workEnvironment: form.careerInfoWorkEnvironment || '',
      outlook: form.careerInfoOutlook || ''
    };
    return { ...form, careerInfo, skills: requiredSkills.map(skill => skill.name), requiredSkills, preferredSkills };
  }
  if (section === 'courses') {
    const paidAmount = form.amount === '' ? null : Number(form.amount);
    return {
      ...form,
      skillsCovered: splitCsv(form.skillsCoveredText || ''),
      skill: splitCsv(form.skillsCoveredText || '')[0] || form.skill,
      amount: form.type === 'Paid' ? paidAmount : 0,
      stream: form.stream || null,
      subDomain: form.subDomain || null,
      role: form.role || null,
      lastVerifiedAt: form.lastVerifiedAt || null
    };
  }
  if (section === 'certifications') {
    return { ...form, amount: form.amount === '' ? null : Number(form.amount), lastVerifiedAt: form.lastVerifiedAt || null };
  }
  if (section === 'jobs') {
    return {
      ...form,
      requirements: splitCsv(form.requirementsText || ''),
      preferredSkills: splitCsv(form.preferredSkillsText || ''),
      expiresAt: form.expiresAt || null,
      lastVerifiedAt: form.lastVerifiedAt || null
    };
  }
  return form;
};

const displayName = (section, row) => {
  if (section === 'streams' || section === 'substreams' || section === 'certifications') return row.name;
  if (section === 'roles' || section === 'courses') return row.title;
  if (section === 'jobs') return `${row.company} · ${row.title}`;
  return row.entityName;
};

const Meta = ({ label, value }) => (
  <div className="text-xs text-stone-600"><span className="font-semibold text-stone-800">{label}:</span> {value || 'Not set'}</div>
);

const Field = ({ label, name, value, onChange, required = false, type = 'text', placeholder, min, step }) => (
  <label className="block space-y-1 text-sm font-medium text-stone-700">
    <span>{label}{required ? ' *' : ''}</span>
    <input name={name} type={type} value={value ?? ''} required={required} min={min} step={step} placeholder={placeholder}
      onChange={event => onChange(name, event.target.value)}
      className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20" />
  </label>
);

const TextField = ({ label, name, value, onChange, rows = 3, required = false, placeholder }) => (
  <label className="block space-y-1 text-sm font-medium text-stone-700">
    <span>{label}{required ? ' *' : ''}</span>
    <textarea name={name} value={value ?? ''} required={required} rows={rows} placeholder={placeholder}
      onChange={event => onChange(name, event.target.value)}
      className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20" />
  </label>
);

const SelectField = ({ label, name, value, options, onChange, required = false }) => (
  <label className="block space-y-1 text-sm font-medium text-stone-700">
    <span>{label}{required ? ' *' : ''}</span>
    <select name={name} value={value ?? ''} required={required} onChange={event => onChange(name, event.target.value)}
      className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-stone-900 focus:border-amber-700 focus:outline-none focus:ring-2 focus:ring-amber-700/20">
      <option value="">Select</option>
      {options.map(option => <option key={option._id} value={option._id}>{option.name || option.title}</option>)}
    </select>
  </label>
);

const ActiveField = ({ value, onChange }) => (
  <label className="inline-flex items-center gap-2 text-sm font-medium text-stone-700">
    <input type="checkbox" checked={value !== false} onChange={event => onChange('isActive', event.target.checked)} /> Active
  </label>
);

const LinkListEditor = ({ label, kind, value = [], onChange }) => {
  const video = kind === 'video';
  const certificate = kind === 'certificate';
  let addLabel = 'resource';
  if (video) addLabel = 'video';
  if (certificate) addLabel = 'certificate link';
  const [draft, setDraft] = useState(() => newLinkDraft(kind));

  const patchItem = (index, key, nextValue) => onChange(value.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: nextValue } : item));
  const addItem = () => {
    if (!draft.url.trim()) return;
    onChange([...value, { ...draft }]);
    setDraft(newLinkDraft(kind));
  };

  return (
    <fieldset className="space-y-3 rounded-md border border-stone-200 p-3">
      <legend className="px-1 text-sm font-semibold text-stone-800">{label}</legend>
      {value.map((item, index) => (
        <div key={item._id || item.url || `${kind}-${index}`} className="grid gap-2 rounded border border-stone-200 p-2 md:grid-cols-2">
          <input aria-label={`${label} label ${index + 1}`} className="rounded border p-2 text-sm" value={video ? item.title || '' : item.label || ''}
            onChange={event => patchItem(index, video ? 'title' : 'label', event.target.value)} placeholder={video ? 'Video title' : 'Resource label'} />
          <input aria-label={`${label} URL ${index + 1}`} className="rounded border p-2 text-sm" type="url" value={item.url || ''}
            onChange={event => patchItem(index, 'url', event.target.value)} placeholder="https://" />
          {!certificate && <input aria-label={`${label} provider ${index + 1}`} className="rounded border p-2 text-sm" value={item.provider || ''}
            onChange={event => patchItem(index, 'provider', event.target.value)} placeholder={video ? 'YouTube' : 'Provider'} />}
          {!certificate && <input aria-label={`${label} skill ${index + 1}`} className="rounded border p-2 text-sm" value={item.skill || ''}
            onChange={event => patchItem(index, 'skill', event.target.value)} placeholder="Associated skill" />}
          {!video && (
            <div className="flex gap-2">
              <select aria-label={`${label} access ${index + 1}`} className="rounded border p-2 text-sm" value={item.type || 'Free'} onChange={event => patchItem(index, 'type', event.target.value)}>
                <option value="Free">Free</option><option value="Paid">Paid</option>
              </select>
              {item.type === 'Paid' && <input aria-label={`${label} price ${index + 1}`} type="number" min="0" className="w-24 rounded border p-2 text-sm" value={item.amount ?? ''}
                onChange={event => patchItem(index, 'amount', event.target.value === '' ? undefined : Number(event.target.value))} placeholder="Price" />}
              {item.type === 'Paid' && <input aria-label={`${label} currency ${index + 1}`} className="w-20 rounded border p-2 text-sm" value={item.currency || ''}
                onChange={event => patchItem(index, 'currency', event.target.value.toUpperCase())} placeholder="Currency" maxLength={3} />}
            </div>
          )}
          <div className="flex items-center justify-between gap-3 text-xs">
            <label className="flex items-center gap-1"><input type="checkbox" checked={item.needsReview !== false} onChange={event => patchItem(index, 'needsReview', event.target.checked)} /> Review required</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={item.isVerified === true} onChange={event => patchItem(index, 'isVerified', event.target.checked)} /> Verified</label>
            <button type="button" className="text-red-700" onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
          </div>
          {item.isVerified && <input aria-label={`${label} verification date ${index + 1}`} type="date" className="rounded border p-2 text-sm" value={dateInput(item.lastVerifiedAt)} onChange={event => patchItem(index, 'lastVerifiedAt', event.target.value)} />}
        </div>
      ))}
      <div className="grid gap-2 md:grid-cols-2">
        <input aria-label={`${label} new label`} className="rounded border p-2 text-sm" value={video ? draft.title : draft.label}
          onChange={event => setDraft({ ...draft, [video ? 'title' : 'label']: event.target.value })} placeholder={video ? 'Video title' : 'Resource label'} />
        <input aria-label={`${label} new URL`} className="rounded border p-2 text-sm" type="url" value={draft.url}
          onChange={event => setDraft({ ...draft, url: event.target.value })} placeholder="https://" />
        {!certificate && <input aria-label={`${label} new provider`} className="rounded border p-2 text-sm" value={draft.provider}
          onChange={event => setDraft({ ...draft, provider: event.target.value })} placeholder={video ? 'YouTube' : 'Provider'} />}
        {!certificate && <input aria-label={`${label} new skill`} className="rounded border p-2 text-sm" value={draft.skill}
          onChange={event => setDraft({ ...draft, skill: event.target.value })} placeholder="Associated skill" />}
        {!video && <select aria-label={`${label} new access`} className="rounded border p-2 text-sm" value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value })}>
          <option value="Free">Free</option><option value="Paid">Paid</option>
        </select>}
        {!video && draft.type === 'Paid' && <input aria-label={`${label} new price`} type="number" min="0" className="rounded border p-2 text-sm" value={draft.amount}
          onChange={event => setDraft({ ...draft, amount: event.target.value === '' ? '' : Number(event.target.value) })} placeholder="Price (optional)" />}
        {!video && draft.type === 'Paid' && <input aria-label={`${label} new currency`} className="rounded border p-2 text-sm" value={draft.currency}
          onChange={event => setDraft({ ...draft, currency: event.target.value.toUpperCase() })} placeholder="Currency" maxLength={3} />}
      </div>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.needsReview} onChange={event => setDraft({ ...draft, needsReview: event.target.checked })} /> Review required</label>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.isVerified} onChange={event => setDraft({ ...draft, isVerified: event.target.checked })} /> Mark verified</label>
      {draft.isVerified && <input aria-label={`${label} new verification date`} type="date" className="rounded border p-2 text-sm" value={draft.lastVerifiedAt} onChange={event => setDraft({ ...draft, lastVerifiedAt: event.target.value })} />}
      <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-amber-800" onClick={addItem}><Plus size={16} /> Add {addLabel}</button>
    </fieldset>
  );
};

const CatalogueManagement = () => {
  const [section, setSection] = useState('streams');
  const [rows, setRows] = useState([]);
  const [references, setReferences] = useState({ streams: [], substreams: [], roles: [] });
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0, limit: 20 });
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(emptyForm('streams'));
  const [saving, setSaving] = useState(false);

  const loadReferences = async () => {
    try {
      const [streams, substreams, roles] = await Promise.all([
        API.get('/admin/streams?limit=100'),
        API.get('/admin/substreams?limit=100'),
        API.get('/admin/roles?limit=100')
      ]);
      setReferences({ streams: streams.data.data, substreams: substreams.data.data, roles: roles.data.data });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load catalogue options.');
    }
  };

  const loadRows = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(pagination.limit), status });
      if (search.trim()) params.set('q', search.trim());
      const { data } = await API.get(`${endpoints[section]}?${params}`);
      setRows(data.data || []);
      const nextPagination = data.pagination || { page: 1, pages: 1, total: (data.data || []).length, limit: pagination.limit };
      setPagination(nextPagination);
      if (page > Math.max(nextPagination.pages, 1)) setPage(Math.max(nextPagination.pages, 1));
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to load catalogue records.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadReferences(); }, []);
  useEffect(() => {
    const timer = setTimeout(() => { void loadRows(); }, 200);
    return () => clearTimeout(timer);
  }, [section, page, status, search]);

  const setField = (name, value) => setForm(current => {
    const updated = { ...current, [name]: value };
    if (name === 'stream') {
      updated.subDomain = '';
      updated.role = '';
    }
    if (name === 'subDomain') updated.role = '';
    return updated;
  });
  const startCreate = () => { setEditing(null); setForm(emptyForm(section)); setEditorOpen(true); };
  const startEdit = row => { setEditing(row._id); setForm(toForm(section, row)); setEditorOpen(true); };

  const save = async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = makePayload(section, form);
      const url = editing ? `${endpoints[section]}/${editing}` : endpoints[section];
      if (editing) await API.put(url, payload);
      else await API.post(url, payload);
      setEditing(null);
      setEditorOpen(false);
      setForm(emptyForm(section));
      await Promise.all([loadRows(), loadReferences()]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to save this record. Check required fields and references.');
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async row => {
    if (!window.confirm(`Deactivate “${displayName(section, row)}”? Existing student progress and applications will be retained.`)) return;
    setError('');
    try {
      await API.delete(`${endpoints[section]}/${row._id}`);
      await Promise.all([loadRows(), loadReferences()]);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to deactivate this record.');
    }
  };

  const renderFields = () => {
    if (section === 'streams') return <>
      <Field label="Branch name" name="name" value={form.name} onChange={setField} required />
      <TextField label="Description" name="description" value={form.description} onChange={setField} required />
      <ActiveField value={form.isActive} onChange={setField} />
    </>;

    if (section === 'substreams') return <>
      <SelectField label="Parent branch" name="stream" value={form.stream} options={references.streams.filter(item => item.isActive !== false)} onChange={setField} required />
      <Field label="Specialization name" name="name" value={form.name} onChange={setField} required />
      <TextField label="Description" name="description" value={form.description} onChange={setField} />
      <TextField label="Specialization skills (comma separated)" name="skillsText" value={form.skillsText ?? toCsv(form.skills)} onChange={setField} rows={2} placeholder="Python, Statistical modeling" />
      <ActiveField value={form.isActive} onChange={setField} />
    </>;

    if (section === 'roles') return <>
      <SelectField label="Specialization" name="subDomain" value={form.subDomain} options={references.substreams.filter(item => item.isActive !== false)} onChange={setField} required />
      <Field label="Role title" name="title" value={form.title} onChange={setField} required />
      <TextField label="Description" name="description" value={form.description} onChange={setField} />
      <TextField label="Required skills (Name|weight|importance)" name="requiredSkillsText" value={form.requiredSkillsText ?? skillSpecsToText(form.requiredSkills?.length ? form.requiredSkills : (form.skills || []).map(name => ({ name })))} onChange={setField} rows={2} placeholder="Python|1|critical, SQL|0.8|high" />
      <TextField label="Preferred skills (Name|weight|importance)" name="preferredSkillsText" value={form.preferredSkillsText ?? skillSpecsToText(form.preferredSkills)} onChange={setField} rows={2} placeholder="Cloud|0.5|medium" />
      <TextField label="Career information" name="careerInfoSummary" value={form.careerInfoSummary ?? form.careerInfo?.summary} onChange={setField} />
      <TextField label="Responsibilities (comma separated)" name="careerInfoResponsibilities" value={form.careerInfoResponsibilities ?? toCsv(form.careerInfo?.responsibilities)} onChange={setField} rows={2} />
      <Field label="Work environment" name="careerInfoWorkEnvironment" value={form.careerInfoWorkEnvironment ?? form.careerInfo?.workEnvironment} onChange={setField} />
      <Field label="Career outlook" name="careerInfoOutlook" value={form.careerInfoOutlook ?? form.careerInfo?.outlook} onChange={setField} />
      <ActiveField value={form.isActive} onChange={setField} />
    </>;

    if (section === 'courses') return <>
      <Field label="Course title" name="title" value={form.title} onChange={setField} required />
      <TextField label="Description" name="description" value={form.description} onChange={setField} />
      <Field label="Primary skill" name="skill" value={form.skill} onChange={setField} required />
      <TextField label="Skills covered (comma separated)" name="skillsCoveredText" value={form.skillsCoveredText ?? toCsv(form.skillsCovered?.length ? form.skillsCovered : [form.skill])} onChange={setField} rows={2} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provider" name="provider" value={form.provider} onChange={setField} required />
        <SelectField label="Access" name="type" value={form.type} options={[{ _id: 'Free', name: 'Free' }, { _id: 'Paid', name: 'Paid' }]} onChange={setField} required />
        <Field label="Price (leave blank if unknown)" name="amount" type="number" min="0" step="0.01" value={form.amount} onChange={setField} />
        <Field label="Currency (ISO code)" name="currency" value={form.currency} onChange={(name, value) => setField(name, value.toUpperCase())} placeholder="USD" />
        <Field label="Duration" name="duration" value={form.duration} onChange={setField} />
        <SelectField label="Difficulty" name="level" value={form.level} options={['Beginner', 'Intermediate', 'Advanced'].map(item => ({ _id: item, name: item }))} onChange={setField} />
        <SelectField label="Branch" name="stream" value={form.stream} options={references.streams.filter(item => item.isActive !== false)} onChange={setField} />
        <SelectField label="Specialization" name="subDomain" value={form.subDomain} options={references.substreams.filter(item => item.isActive !== false)} onChange={setField} />
        <SelectField label="Role" name="role" value={form.role} options={references.roles.filter(item => item.isActive !== false)} onChange={setField} />
        <Field label="Course URL" name="link" type="url" value={form.link} onChange={setField} required />
        <Field label="Provider record ID" name="externalMetadata.providerId" value={form.externalMetadata?.providerId} onChange={(name, value) => setField('externalMetadata', { ...form.externalMetadata, providerId: value })} />
        <Field label="Provider URL" name="externalMetadata.providerUrl" type="url" value={form.externalMetadata?.providerUrl} onChange={(name, value) => setField('externalMetadata', { ...form.externalMetadata, providerUrl: value })} />
      </div>
      <TextField label="Provider/source notes" name="externalMetadata.source" value={form.externalMetadata?.source} onChange={(name, value) => setField('externalMetadata', { ...form.externalMetadata, source: value })} rows={2} />
      <Field label="Last verified" name="lastVerifiedAt" type="date" value={form.lastVerifiedAt} onChange={setField} />
      <LinkListEditor label="Learning resources" kind="resource" value={form.resourceLinks || []} onChange={value => setField('resourceLinks', value)} />
      <LinkListEditor label="YouTube videos" kind="video" value={form.videoLinks || []} onChange={value => setField('videoLinks', value)} />
      <LinkListEditor label="Course certificate links" kind="certificate" value={form.certificateLinks || []} onChange={value => setField('certificateLinks', value)} />
      <ActiveField value={form.isActive} onChange={setField} />
    </>;

    if (section === 'certifications') return <>
      <Field label="Certification name" name="name" value={form.name} onChange={setField} required />
      <Field label="Issuing organization" name="issuer" value={form.issuer} onChange={setField} required />
      <Field label="Exam name" name="examName" value={form.examName} onChange={setField} />
      <Field label="Exam code" name="examCode" value={form.examCode} onChange={setField} />
      <Field label="Exam URL" name="examUrl" type="url" value={form.examUrl} onChange={setField} />
      <Field label="Official URL (unverified until reviewed)" name="officialUrl" type="url" value={form.officialUrl} onChange={setField} />
      <Field label="Price (leave blank if unknown)" name="amount" type="number" min="0" step="0.01" value={form.amount} onChange={setField} />
      <Field label="Currency (ISO code)" name="currency" value={form.currency} onChange={(name, value) => setField(name, value.toUpperCase())} placeholder="USD" />
      <SelectField label="Difficulty" name="difficulty" value={form.difficulty} options={['Beginner', 'Intermediate', 'Advanced'].map(item => ({ _id: item, name: item }))} onChange={setField} />
      <SelectField label="Specialization" name="subDomain" value={form.subDomain} options={references.substreams.filter(item => item.isActive !== false)} onChange={setField} required />
      <label className="block space-y-1 text-sm font-medium text-stone-700">
        <span>Associated roles</span>
        <select multiple value={form.roles || []} onChange={event => setField('roles', Array.from(event.target.selectedOptions, option => option.value))} className="w-full rounded-md border border-stone-300 bg-white px-3 py-2">
          {references.roles.filter(item => idOf(item.subDomain) === form.subDomain && item.isActive !== false).map(role => <option key={role._id} value={role._id}>{role.title}</option>)}
        </select>
      </label>
      <SelectField label="Verification status" name="verificationStatus" value={form.verificationStatus} options={['unverified', 'pending', 'verified', 'expired'].map(item => ({ _id: item, name: item }))} onChange={setField} />
      <Field label="Last verified" name="lastVerifiedAt" type="date" value={form.lastVerifiedAt} onChange={setField} />
      <ActiveField value={form.isActive} onChange={setField} />
    </>;

    if (section === 'jobs') return <>
      <Field label="Company" name="company" value={form.company} onChange={setField} required />
      <Field label="Job title" name="title" value={form.title} onChange={setField} required />
      <SelectField label="Career role" name="role" value={form.role} options={references.roles.filter(item => item.isActive !== false)} onChange={setField} required />
      <TextField label="Required skills (comma separated; do not guess)" name="requirementsText" value={form.requirementsText ?? toCsv(form.requirements)} onChange={setField} rows={2} />
      <TextField label="Preferred skills (comma separated)" name="preferredSkillsText" value={form.preferredSkillsText ?? toCsv(form.preferredSkills)} onChange={setField} rows={2} />
      <Field label="Salary range" name="salaryRange" value={form.salaryRange} onChange={setField} placeholder="Leave blank if unknown" />
      <Field label="Currency (ISO code)" name="currency" value={form.currency} onChange={(name, value) => setField(name, value.toUpperCase())} placeholder="USD" />
      <Field label="Location" name="location" value={form.location} onChange={setField} />
      <Field label="Application URL" name="applicationUrl" type="url" value={form.applicationUrl || form.link} onChange={setField} />
      <TextField label="Description" name="description" value={form.description} onChange={setField} />
      <Field label="Source" name="source" value={form.source} onChange={setField} />
      <Field label="Source record ID" name="externalId" value={form.externalId} onChange={setField} />
      <Field label="Expiry date" name="expiresAt" type="date" value={form.expiresAt} onChange={setField} />
      <Field label="Last verified" name="lastVerifiedAt" type="date" value={form.lastVerifiedAt} onChange={setField} />
      <ActiveField value={form.isActive} onChange={setField} />
    </>;

    return null;
  };

  const renderRow = row => {
    if (section === 'streams') return <><Meta label="Description" value={row.description} /><Meta label="Slug" value={row.slug} />{statusCell(row)}</>;
    if (section === 'substreams') return <><Meta label="Branch" value={row.stream?.name} /><Meta label="Skills" value={(row.skills || []).join(', ')} /><Meta label="Slug" value={row.slug} />{statusCell(row)}</>;
    if (section === 'roles') return <><Meta label="Specialization" value={row.subDomain?.name} /><Meta label="Required skills" value={toCsv(row.requiredSkills?.length ? row.requiredSkills : row.skills)} /><Meta label="Preferred skills" value={toCsv(row.preferredSkills)} />{statusCell(row)}</>;
    if (section === 'courses') {
      const accessParts = [row.type || 'Unknown'];
      if (row.type === 'Paid' && row.amount != null) accessParts.push(`${row.amount} ${row.currency || ''}`.trim());
      return <><Meta label="Provider" value={row.provider} /><Meta label="Access" value={accessParts.join(' · ')} /><Meta label="Level" value={row.level} />{statusCell(row)}</>;
    }
    if (section === 'certifications') return <><Meta label="Issuer" value={row.issuer} /><Meta label="Specialization" value={row.subDomain?.name} /><Meta label="Verification" value={row.verificationStatus || 'unverified'} />{statusCell(row)}</>;
    if (section === 'jobs') return <><Meta label="Role" value={row.role?.title} /><Meta label="Salary" value={row.salaryRange ? `${row.salaryRange} ${row.currency || ''}` : 'Not listed'} /><Meta label="Expiry" value={row.expiresAt ? new Date(row.expiresAt).toLocaleDateString() : 'Not set'} />{statusCell(row)}</>;
    return <><Meta label="Action" value={row.action} /><Meta label="Type" value={row.entityType} /><Meta label="Actor" value={row.actor?.name} /><Meta label="Date" value={new Date(row.createdAt).toLocaleString()} /></>;
  };

  const statusCell = row => <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${row.isActive === false ? 'bg-stone-100 text-stone-600' : 'bg-emerald-100 text-emerald-800'}`}>{row.isActive === false ? 'Inactive' : 'Active'}</span>;

  const title = sections.find(item => item.id === section)?.label || 'Catalogue';
  const isAudit = section === 'audit';

  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-stone-900">Catalogue management</h2>
        <p className="mt-1 text-sm text-stone-600">Maintain branches, learning paths, credentials, resources, and opportunities.</p>
      </div>
      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {sections.map(item => {
          const Icon = item.icon;
          return <button key={item.id} type="button" onClick={() => { setSection(item.id); setPage(1); setEditing(null); }}
            className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold ${section === item.id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}`}>
            <Icon size={16} /> {item.label}
          </button>;
        })}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-lg font-semibold text-stone-900">{title}</h3>
        {!isAudit && <button type="button" onClick={startCreate} className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900"><Plus size={16} /> Add {singularLabels[section]}</button>}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500" />
          <input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder={`Search ${title.toLowerCase()}`} className="w-full rounded-md border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm" />
        </label>
        {!isAudit && <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm">
          <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>}
      </div>
      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {loading && <div className="flex items-center gap-2 py-10 text-stone-600"><Loader2 className="animate-spin" size={18} /> Loading catalogue…</div>}
      {!loading && rows.length === 0 && <div className="rounded-md border border-dashed border-stone-300 bg-white px-6 py-12 text-center text-sm text-stone-500">No matching records.</div>}
      {!loading && rows.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-stone-200 bg-white">
          <table className="w-full min-w-[700px] text-left">
            <thead className="bg-stone-100 text-xs uppercase text-stone-600"><tr><th className="px-4 py-3">Record</th><th className="px-4 py-3">Details</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map(row => <tr key={row._id} className="align-top hover:bg-stone-50">
                <td className="px-4 py-4"><div className="font-semibold text-stone-900">{displayName(section, row)}</div>{row.slug && <div className="mt-1 text-xs text-stone-500">{row.slug}</div>}</td>
                <td className="px-4 py-4"><div className="grid gap-1 sm:grid-cols-2">{renderRow(row)}</div></td>
                <td className="px-4 py-4"><div className="flex justify-end gap-2">
                  {!isAudit && <button type="button" title="Edit record" onClick={() => startEdit(row)} className="rounded border border-stone-300 p-2 text-stone-700 hover:bg-stone-100"><Edit size={16} /></button>}
                  {!isAudit && row.isActive !== false && <button type="button" title="Deactivate record" onClick={() => void deactivate(row)} className="rounded border border-red-200 p-2 text-red-700 hover:bg-red-50"><Trash2 size={16} /></button>}
                </div></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between text-sm text-stone-600">
        <span>{pagination.total} records · page {pagination.page} of {Math.max(pagination.pages, 1)}</span>
        <div className="flex gap-2"><button type="button" disabled={page <= 1 || loading} onClick={() => setPage(current => current - 1)} className="rounded border px-3 py-1 disabled:opacity-40">Previous</button><button type="button" disabled={page >= pagination.pages || loading} onClick={() => setPage(current => current + 1)} className="rounded border px-3 py-1 disabled:opacity-40">Next</button></div>
      </div>
      {editing !== null && <p className="text-xs text-stone-500">Editing a catalogue record. Change Active to reactivate or deactivate it.</p>}
      {editorOpen && form && section !== 'audit' && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <dialog open aria-labelledby="catalogue-editor-title" className="m-0 max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-0 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-200 bg-white px-5 py-4">
              <h3 id="catalogue-editor-title" className="text-lg font-bold text-stone-900">{editing ? 'Edit' : 'Add'} {singularLabels[section]}</h3>
              <button type="button" onClick={() => { setEditing(null); setEditorOpen(false); setForm(emptyForm(section)); }} className="rounded px-3 py-1 text-stone-600 hover:bg-stone-100">Close</button>
            </div>
            <form onSubmit={save} className="space-y-4 p-5">
              {renderFields()}
              <div className="flex justify-end gap-2 border-t border-stone-200 pt-4">
                <button type="button" onClick={() => { setEditing(null); setEditorOpen(false); setForm(emptyForm(section)); }} className="rounded border border-stone-300 px-4 py-2 text-sm font-semibold">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded bg-amber-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving && <Loader2 className="animate-spin" size={16} />}{editing ? 'Save changes' : 'Create record'}</button>
              </div>
            </form>
          </dialog>
        </div>
      )}
    </section>
  );
};

export default CatalogueManagement;
