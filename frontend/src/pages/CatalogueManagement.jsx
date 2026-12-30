import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Check,
  Compass,
  Edit,
  Layers3,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import API from '../api/axios';
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  Skeleton,
} from '../components/ui';
import { cx, friendlyError, inputClass, selectClass } from '../lib/styles';
import {
  dateInput,
  emptyForm,
  idOf,
  makePayload,
  newLinkDraft,
  skillSpecsToText,
  toCsv,
  toForm,
} from './catalogueFormModel';

const sections = [
  { id: 'streams', label: 'Branches', icon: Layers3 },
  { id: 'substreams', label: 'Specializations', icon: Compass },
  { id: 'roles', label: 'Career Roles', icon: Briefcase },
  { id: 'courses', label: 'Courses & Resources', icon: BookOpen },
  { id: 'certifications', label: 'Certifications', icon: ShieldCheck },
  { id: 'jobs', label: 'Jobs', icon: Users },
  { id: 'audit', label: 'Change Log', icon: Check },
];

const endpoints = {
  streams: '/admin/streams',
  substreams: '/admin/substreams',
  roles: '/admin/roles',
  courses: '/admin/courses',
  certifications: '/admin/certifications',
  jobs: '/admin/jobs',
  audit: '/admin/catalog-audit-logs',
};

const singularLabels = {
  streams: 'branch',
  substreams: 'specialization',
  roles: 'role',
  courses: 'course',
  certifications: 'certification',
  jobs: 'job',
};

const displayName = (section, row) => {
  if (section === 'streams' || section === 'substreams' || section === 'certifications') return row.name;
  if (section === 'roles' || section === 'courses') return row.title;
  if (section === 'jobs') return `${row.company} · ${row.title}`;
  return row.entityName;
};

const Meta = ({ label, value }) => (
  <div className="text-xs leading-relaxed text-muted">
    <span className="font-medium text-ink/80">{label}:</span> {value || 'Not set'}
  </div>
);

const compactInput = 'w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ink placeholder:text-faint transition-colors focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/15 disabled:cursor-not-allowed disabled:opacity-60';
const compactSelect = cx(selectClass, 'py-2 text-sm');
const checkClass = 'h-4 w-4 accent-forest';

const FormField = ({ label, name, value, onChange, required = false, type = 'text', placeholder, min, step }) => {
  const id = `catalogue-${name.replaceAll('.', '-')}`;
  return (
    <label htmlFor={id} className="block space-y-1.5 text-sm font-medium text-ink/90">
      <span>
        {label}
        {required ? <span className="text-clay"> *</span> : null}
      </span>
      <input
        id={id}
        name={name}
        type={type}
        value={value ?? ''}
        required={required}
        min={min}
        step={step}
        placeholder={placeholder}
        onChange={(event) => onChange(name, event.target.value)}
        className={inputClass}
      />
    </label>
  );
};

const TextFormField = ({ label, name, value, onChange, rows = 3, required = false, placeholder }) => {
  const id = `catalogue-${name.replaceAll('.', '-')}`;
  return (
    <label htmlFor={id} className="block space-y-1.5 text-sm font-medium text-ink/90">
      <span>
        {label}
        {required ? <span className="text-clay"> *</span> : null}
      </span>
      <textarea
        id={id}
        name={name}
        value={value ?? ''}
        required={required}
        rows={rows}
        placeholder={placeholder}
        onChange={(event) => onChange(name, event.target.value)}
        className={cx(inputClass, 'resize-y leading-relaxed')}
      />
    </label>
  );
};

const SelectField = ({ label, name, value, options, onChange, required = false }) => {
  const id = `catalogue-${name.replaceAll('.', '-')}`;
  return (
    <label htmlFor={id} className="block space-y-1.5 text-sm font-medium text-ink/90">
      <span>
        {label}
        {required ? <span className="text-clay"> *</span> : null}
      </span>
      <select
        id={id}
        name={name}
        value={value ?? ''}
        required={required}
        onChange={(event) => onChange(name, event.target.value)}
        className={selectClass}
      >
        <option value="">Select</option>
        {options.map((option) => (
          <option key={option._id} value={option._id}>
            {option.name || option.title}
          </option>
        ))}
      </select>
    </label>
  );
};

const ActiveField = ({ value, onChange }) => (
  <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-raised/50 px-3 py-2 text-sm font-medium text-ink/85">
    <input
      type="checkbox"
      checked={value !== false}
      onChange={(event) => onChange('isActive', event.target.checked)}
      className={checkClass}
    />
    Active in catalogue
  </label>
);

const LinkListEditor = ({ label, kind, value = [], onChange }) => {
  const video = kind === 'video';
  const certificate = kind === 'certificate';
  let addLabel = 'resource';
  if (video) addLabel = 'video';
  if (certificate) addLabel = 'certificate link';
  const [draft, setDraft] = useState(() => newLinkDraft(kind));

  const patchItem = (index, key, nextValue) =>
    onChange(value.map((item, itemIndex) => (itemIndex === index ? { ...item, [key]: nextValue } : item)));
  const addItem = () => {
    if (!draft.url.trim()) return;
    onChange([...value, { ...draft }]);
    setDraft(newLinkDraft(kind));
  };

  return (
    <fieldset className="space-y-3 rounded-lg border border-line/80 bg-canvas/25 p-3.5">
      <legend className="px-1.5 text-xs font-medium uppercase tracking-[0.1em] text-faint">{label}</legend>

      {value.map((item, index) => (
        <div
          key={item._id || item.url || `${kind}-${index}`}
          className="grid gap-2.5 rounded-lg border border-line bg-panel p-3 md:grid-cols-2"
        >
          <input
            aria-label={`${label} label ${index + 1}`}
            className={compactInput}
            value={video ? item.title || '' : item.label || ''}
            onChange={(event) => patchItem(index, video ? 'title' : 'label', event.target.value)}
            placeholder={video ? 'Video title' : 'Resource label'}
          />
          <input
            aria-label={`${label} URL ${index + 1}`}
            className={compactInput}
            type="url"
            value={item.url || ''}
            onChange={(event) => patchItem(index, 'url', event.target.value)}
            placeholder="https://"
          />
          {!certificate ? (
            <input
              aria-label={`${label} provider ${index + 1}`}
              className={compactInput}
              value={item.provider || ''}
              onChange={(event) => patchItem(index, 'provider', event.target.value)}
              placeholder={video ? 'YouTube' : 'Provider'}
            />
          ) : null}
          {!certificate ? (
            <input
              aria-label={`${label} skill ${index + 1}`}
              className={compactInput}
              value={item.skill || ''}
              onChange={(event) => patchItem(index, 'skill', event.target.value)}
              placeholder="Associated skill"
            />
          ) : null}
          {!video ? (
            <div className="flex flex-wrap gap-2">
              <select
                aria-label={`${label} access ${index + 1}`}
                className={cx(compactSelect, 'w-auto min-w-24')}
                value={item.type || 'Free'}
                onChange={(event) => patchItem(index, 'type', event.target.value)}
              >
                <option value="Free">Free</option>
                <option value="Paid">Paid</option>
              </select>
              {item.type === 'Paid' ? (
                <>
                  <input
                    aria-label={`${label} price ${index + 1}`}
                    type="number"
                    min="0"
                    className={cx(compactInput, 'w-24')}
                    value={item.amount ?? ''}
                    onChange={(event) =>
                      patchItem(index, 'amount', event.target.value === '' ? undefined : Number(event.target.value))
                    }
                    placeholder="Price"
                  />
                  <input
                    aria-label={`${label} currency ${index + 1}`}
                    className={cx(compactInput, 'w-20')}
                    value={item.currency || ''}
                    onChange={(event) => patchItem(index, 'currency', event.target.value.toUpperCase())}
                    placeholder="Currency"
                    maxLength={3}
                  />
                </>
              ) : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted md:col-span-2">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  className={checkClass}
                  checked={item.needsReview !== false}
                  onChange={(event) => patchItem(index, 'needsReview', event.target.checked)}
                />
                Review required
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  className={checkClass}
                  checked={item.isVerified === true}
                  onChange={(event) => patchItem(index, 'isVerified', event.target.checked)}
                />
                Verified
              </label>
            </div>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-clay transition-colors hover:text-ember-600"
              onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
            >
              <Trash2 size={13} aria-hidden="true" /> Remove
            </button>
          </div>
          {item.isVerified ? (
            <input
              aria-label={`${label} verification date ${index + 1}`}
              type="date"
              className={cx(compactInput, 'md:col-span-2')}
              value={dateInput(item.lastVerifiedAt)}
              onChange={(event) => patchItem(index, 'lastVerifiedAt', event.target.value)}
            />
          ) : null}
        </div>
      ))}

      <div className="rounded-lg border border-dashed border-line/90 p-3">
        <p className="text-xs font-medium text-muted">Add a new {addLabel}</p>
        <div className="mt-2.5 grid gap-2.5 md:grid-cols-2">
          <input
            aria-label={`${label} new label`}
            className={compactInput}
            value={video ? draft.title : draft.label}
            onChange={(event) => setDraft({ ...draft, [video ? 'title' : 'label']: event.target.value })}
            placeholder={video ? 'Video title' : 'Resource label'}
          />
          <input
            aria-label={`${label} new URL`}
            className={compactInput}
            type="url"
            value={draft.url}
            onChange={(event) => setDraft({ ...draft, url: event.target.value })}
            placeholder="https://"
          />
          {!certificate ? (
            <input
              aria-label={`${label} new provider`}
              className={compactInput}
              value={draft.provider}
              onChange={(event) => setDraft({ ...draft, provider: event.target.value })}
              placeholder={video ? 'YouTube' : 'Provider'}
            />
          ) : null}
          {!certificate ? (
            <input
              aria-label={`${label} new skill`}
              className={compactInput}
              value={draft.skill}
              onChange={(event) => setDraft({ ...draft, skill: event.target.value })}
              placeholder="Associated skill"
            />
          ) : null}
          {!video ? (
            <select
              aria-label={`${label} new access`}
              className={compactSelect}
              value={draft.type}
              onChange={(event) => setDraft({ ...draft, type: event.target.value })}
            >
              <option value="Free">Free</option>
              <option value="Paid">Paid</option>
            </select>
          ) : null}
          {!video && draft.type === 'Paid' ? (
            <input
              aria-label={`${label} new price`}
              type="number"
              min="0"
              className={compactInput}
              value={draft.amount}
              onChange={(event) =>
                setDraft({ ...draft, amount: event.target.value === '' ? '' : Number(event.target.value) })
              }
              placeholder="Price (optional)"
            />
          ) : null}
          {!video && draft.type === 'Paid' ? (
            <input
              aria-label={`${label} new currency`}
              className={compactInput}
              value={draft.currency}
              onChange={(event) => setDraft({ ...draft, currency: event.target.value.toUpperCase() })}
              placeholder="Currency"
              maxLength={3}
            />
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted">
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              className={checkClass}
              checked={draft.needsReview}
              onChange={(event) => setDraft({ ...draft, needsReview: event.target.checked })}
            />
            Review required
          </label>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              className={checkClass}
              checked={draft.isVerified}
              onChange={(event) => setDraft({ ...draft, isVerified: event.target.checked })}
            />
            Mark verified
          </label>
          {draft.isVerified ? (
            <input
              aria-label={`${label} new verification date`}
              type="date"
              className={cx(compactInput, 'w-auto')}
              value={draft.lastVerifiedAt}
              onChange={(event) => setDraft({ ...draft, lastVerifiedAt: event.target.value })}
            />
          ) : null}
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={Plus}
          onClick={addItem}
          disabled={!draft.url.trim()}
          className="mt-3"
        >
          Add {addLabel}
        </Button>
      </div>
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
  const [successMessage, setSuccessMessage] = useState('');
  const [saveError, setSaveError] = useState('');
  const [editing, setEditing] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(emptyForm('streams'));
  const [saving, setSaving] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivating, setDeactivating] = useState(false);

  const loadReferences = useCallback(async () => {
    try {
      const [streams, substreams, roles] = await Promise.all([
        API.get('/admin/streams?limit=100'),
        API.get('/admin/substreams?limit=100'),
        API.get('/admin/roles?limit=100'),
      ]);
      setReferences({
        streams: streams.data.data || [],
        substreams: substreams.data.data || [],
        roles: roles.data.data || [],
      });
    } catch (requestError) {
      setError(friendlyError(requestError, 'Unable to load catalogue options.'));
    }
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(pagination.limit), status });
      if (search.trim()) params.set('q', search.trim());
      const { data } = await API.get(`${endpoints[section]}?${params}`);
      setRows(data.data || []);
      const nextPagination = data.pagination || {
        page: 1,
        pages: 1,
        total: (data.data || []).length,
        limit: pagination.limit,
      };
      setPagination(nextPagination);
      if (page > Math.max(nextPagination.pages, 1)) setPage(Math.max(nextPagination.pages, 1));
    } catch (requestError) {
      setError(friendlyError(requestError, 'Unable to load catalogue records.'));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [page, pagination.limit, search, section, status]);

  useEffect(() => {
    void loadReferences();
  }, [loadReferences]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadRows();
    }, 200);
    return () => clearTimeout(timer);
  }, [loadRows]);

  useEffect(() => {
    if (!editorOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) {
        setEditing(null);
        setEditorOpen(false);
        setForm(emptyForm(section));
        setSaveError('');
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [editorOpen, saving, section]);

  const setField = (name, value) =>
    setForm((current) => {
      const updated = { ...current, [name]: value };
      if (name === 'stream') {
        updated.subDomain = '';
        updated.role = '';
      }
      if (name === 'subDomain') updated.role = '';
      return updated;
    });

  const startCreate = () => {
    setSuccessMessage('');
    setSaveError('');
    setEditing(null);
    setForm(emptyForm(section));
    setEditorOpen(true);
  };

  const startEdit = (row) => {
    setSuccessMessage('');
    setSaveError('');
    setEditing(row._id);
    setForm(toForm(section, row));
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditing(null);
    setEditorOpen(false);
    setForm(emptyForm(section));
    setSaveError('');
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSaveError('');
    setSuccessMessage('');
    try {
      const payload = makePayload(section, form);
      const url = editing ? `${endpoints[section]}/${editing}` : endpoints[section];
      if (editing) await API.put(url, payload);
      else await API.post(url, payload);
      setSuccessMessage(`Catalogue record ${editing ? 'updated' : 'created'} successfully.`);
      setEditing(null);
      setEditorOpen(false);
      setForm(emptyForm(section));
      await Promise.all([loadRows(), loadReferences()]);
    } catch (requestError) {
      setSaveError(
        friendlyError(requestError, 'Unable to save this record. Check required fields and references.')
      );
    } finally {
      setSaving(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivateTarget) return;
    const target = deactivateTarget;
    setDeactivating(true);
    setError('');
    setSuccessMessage('');
    try {
      await API.delete(`${endpoints[section]}/${target._id}`);
      setSuccessMessage(`Deactivated “${displayName(section, target)}”.`);
      setDeactivateTarget(null);
      await Promise.all([loadRows(), loadReferences()]);
    } catch (requestError) {
      setError(friendlyError(requestError, 'Unable to deactivate this record.'));
      setDeactivateTarget(null);
    } finally {
      setDeactivating(false);
    }
  };

  const closeDeactivateDialog = useCallback(() => {
    if (!deactivating) setDeactivateTarget(null);
  }, [deactivating]);

  const renderFields = () => {
    if (section === 'streams') {
      return (
        <>
          <FormField label="Branch name" name="name" value={form.name} onChange={setField} required />
          <TextFormField label="Description" name="description" value={form.description} onChange={setField} required />
          <ActiveField value={form.isActive} onChange={setField} />
        </>
      );
    }

    if (section === 'substreams') {
      return (
        <>
          <SelectField
            label="Parent branch"
            name="stream"
            value={form.stream}
            options={references.streams.filter((item) => item.isActive !== false)}
            onChange={setField}
            required
          />
          <FormField
            label="Specialization name"
            name="name"
            value={form.name}
            onChange={setField}
            required
          />
          <TextFormField label="Description" name="description" value={form.description} onChange={setField} />
          <TextFormField
            label="Specialization skills (comma separated)"
            name="skillsText"
            value={form.skillsText}
            onChange={setField}
            rows={2}
            placeholder="Python, Statistical modeling"
          />
          <ActiveField value={form.isActive} onChange={setField} />
        </>
      );
    }

    if (section === 'roles') {
      return (
        <>
          <SelectField
            label="Specialization"
            name="subDomain"
            value={form.subDomain}
            options={references.substreams.filter((item) => item.isActive !== false)}
            onChange={setField}
            required
          />
          <FormField label="Role title" name="title" value={form.title} onChange={setField} required />
          <TextFormField label="Description" name="description" value={form.description} onChange={setField} />
          <TextFormField
            label="Required skills (Name|weight|importance)"
            name="requiredSkillsText"
            value={
              form.requiredSkillsText ??
              skillSpecsToText(
                form.requiredSkills?.length
                  ? form.requiredSkills
                  : (form.skills || []).map((name) => ({ name }))
              )
            }
            onChange={setField}
            rows={2}
            placeholder="Python|1|critical, SQL|0.8|high"
          />
          <TextFormField
            label="Preferred skills (Name|weight|importance)"
            name="preferredSkillsText"
            value={form.preferredSkillsText ?? skillSpecsToText(form.preferredSkills)}
            onChange={setField}
            rows={2}
            placeholder="Cloud|0.5|medium"
          />
          <TextFormField
            label="Career information"
            name="careerInfoSummary"
            value={form.careerInfoSummary ?? form.careerInfo?.summary}
            onChange={setField}
          />
          <TextFormField
            label="Responsibilities (comma separated)"
            name="careerInfoResponsibilities"
            value={form.careerInfoResponsibilities ?? toCsv(form.careerInfo?.responsibilities)}
            onChange={setField}
            rows={2}
          />
          <FormField
            label="Work environment"
            name="careerInfoWorkEnvironment"
            value={form.careerInfoWorkEnvironment ?? form.careerInfo?.workEnvironment}
            onChange={setField}
          />
          <FormField
            label="Career outlook"
            name="careerInfoOutlook"
            value={form.careerInfoOutlook ?? form.careerInfo?.outlook}
            onChange={setField}
          />
          <ActiveField value={form.isActive} onChange={setField} />
        </>
      );
    }

    if (section === 'courses') {
      return (
        <>
          <FormField label="Course title" name="title" value={form.title} onChange={setField} required />
          <TextFormField label="Description" name="description" value={form.description} onChange={setField} />
          <FormField label="Primary skill" name="skill" value={form.skill} onChange={setField} required />
          <TextFormField
            label="Skills covered (comma separated)"
            name="skillsCoveredText"
            value={form.skillsCoveredText ?? toCsv(form.skillsCovered?.length ? form.skillsCovered : [form.skill])}
            onChange={setField}
            rows={2}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Provider" name="provider" value={form.provider} onChange={setField} required />
            <SelectField
              label="Access"
              name="type"
              value={form.type}
              options={[
                { _id: 'Free', name: 'Free' },
                { _id: 'Paid', name: 'Paid' },
              ]}
              onChange={setField}
              required
            />
            <FormField
              label="Price (leave blank if unknown)"
              name="amount"
              type="number"
              min="0"
              step="0.01"
              value={form.amount}
              onChange={setField}
            />
            <FormField
              label="Currency (ISO code)"
              name="currency"
              value={form.currency}
              onChange={(name, value) => setField(name, value.toUpperCase())}
              placeholder="USD"
            />
            <FormField label="Duration" name="duration" value={form.duration} onChange={setField} />
            <SelectField
              label="Difficulty"
              name="level"
              value={form.level}
              options={['Beginner', 'Intermediate', 'Advanced'].map((item) => ({ _id: item, name: item }))}
              onChange={setField}
            />
            <SelectField
              label="Branch"
              name="stream"
              value={form.stream}
              options={references.streams.filter((item) => item.isActive !== false)}
              onChange={setField}
            />
            <SelectField
              label="Specialization"
              name="subDomain"
              value={form.subDomain}
              options={references.substreams.filter((item) => item.isActive !== false)}
              onChange={setField}
            />
            <SelectField
              label="Role"
              name="role"
              value={form.role}
              options={references.roles.filter((item) => item.isActive !== false)}
              onChange={setField}
            />
            <FormField label="Course URL" name="link" type="url" value={form.link} onChange={setField} required />
            <FormField
              label="Provider record ID"
              name="externalMetadata.providerId"
              value={form.externalMetadata?.providerId}
              onChange={(name, value) => setField('externalMetadata', { ...form.externalMetadata, providerId: value })}
            />
            <FormField
              label="Provider URL"
              name="externalMetadata.providerUrl"
              type="url"
              value={form.externalMetadata?.providerUrl}
              onChange={(name, value) =>
                setField('externalMetadata', { ...form.externalMetadata, providerUrl: value })
              }
            />
          </div>
          <TextFormField
            label="Provider/source notes"
            name="externalMetadata.source"
            value={form.externalMetadata?.source}
            onChange={(name, value) => setField('externalMetadata', { ...form.externalMetadata, source: value })}
            rows={2}
          />
          <FormField
            label="Last verified"
            name="lastVerifiedAt"
            type="date"
            value={form.lastVerifiedAt}
            onChange={setField}
          />
          <LinkListEditor
            label="Learning resources"
            kind="resource"
            value={form.resourceLinks || []}
            onChange={(value) => setField('resourceLinks', value)}
          />
          <LinkListEditor
            label="YouTube videos"
            kind="video"
            value={form.videoLinks || []}
            onChange={(value) => setField('videoLinks', value)}
          />
          <LinkListEditor
            label="Course certificate links"
            kind="certificate"
            value={form.certificateLinks || []}
            onChange={(value) => setField('certificateLinks', value)}
          />
          <ActiveField value={form.isActive} onChange={setField} />
        </>
      );
    }

    if (section === 'certifications') {
      return (
        <>
          <FormField
            label="Certification name"
            name="name"
            value={form.name}
            onChange={setField}
            required
          />
          <FormField
            label="Issuing organization"
            name="issuer"
            value={form.issuer}
            onChange={setField}
            required
          />
          <FormField label="Exam name" name="examName" value={form.examName} onChange={setField} />
          <FormField label="Exam code" name="examCode" value={form.examCode} onChange={setField} />
          <FormField label="Exam URL" name="examUrl" type="url" value={form.examUrl} onChange={setField} />
          <FormField
            label="Official URL (unverified until reviewed)"
            name="officialUrl"
            type="url"
            value={form.officialUrl}
            onChange={setField}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Price (leave blank if unknown)"
              name="amount"
              type="number"
              min="0"
              step="0.01"
              value={form.amount}
              onChange={setField}
            />
            <FormField
              label="Currency (ISO code)"
              name="currency"
              value={form.currency}
              onChange={(name, value) => setField(name, value.toUpperCase())}
              placeholder="USD"
            />
            <SelectField
              label="Difficulty"
              name="difficulty"
              value={form.difficulty}
              options={['Beginner', 'Intermediate', 'Advanced'].map((item) => ({ _id: item, name: item }))}
              onChange={setField}
            />
            <SelectField
              label="Specialization"
              name="subDomain"
              value={form.subDomain}
              options={references.substreams.filter((item) => item.isActive !== false)}
              onChange={setField}
              required
            />
          </div>
          <label htmlFor="catalogue-roles" className="block space-y-1.5 text-sm font-medium text-ink/90">
            <span>Associated roles</span>
            <select
              id="catalogue-roles"
              multiple
              value={form.roles || []}
              onChange={(event) =>
                setField('roles', Array.from(event.target.selectedOptions, (option) => option.value))
              }
              className={cx(inputClass, 'min-h-28 py-2')}
            >
              {references.roles
                .filter((item) => idOf(item.subDomain) === form.subDomain && item.isActive !== false)
                .map((role) => (
                  <option key={role._id} value={role._id}>
                    {role.title}
                  </option>
                ))}
            </select>
            <span className="block text-xs font-normal text-faint">
              Hold Ctrl or Cmd to select more than one role.
            </span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Verification status"
              name="verificationStatus"
              value={form.verificationStatus}
              options={['unverified', 'pending', 'verified', 'expired'].map((item) => ({ _id: item, name: item }))}
              onChange={setField}
            />
            <FormField
              label="Last verified"
              name="lastVerifiedAt"
              type="date"
              value={form.lastVerifiedAt}
              onChange={setField}
            />
          </div>
          <ActiveField value={form.isActive} onChange={setField} />
        </>
      );
    }

    if (section === 'jobs') {
      return (
        <>
          <FormField label="Company" name="company" value={form.company} onChange={setField} required />
          <FormField label="Job title" name="title" value={form.title} onChange={setField} required />
          <SelectField
            label="Career role"
            name="role"
            value={form.role}
            options={references.roles.filter((item) => item.isActive !== false)}
            onChange={setField}
            required
          />
          <TextFormField
            label="Required skills (comma separated; do not guess)"
            name="requirementsText"
            value={form.requirementsText ?? toCsv(form.requirements)}
            onChange={setField}
            rows={2}
          />
          <TextFormField
            label="Preferred skills (comma separated)"
            name="preferredSkillsText"
            value={form.preferredSkillsText ?? toCsv(form.preferredSkills)}
            onChange={setField}
            rows={2}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Salary range"
              name="salaryRange"
              value={form.salaryRange}
              onChange={setField}
              placeholder="Leave blank if unknown"
            />
            <FormField
              label="Currency (ISO code)"
              name="currency"
              value={form.currency}
              onChange={(name, value) => setField(name, value.toUpperCase())}
              placeholder="USD"
            />
            <FormField label="Location" name="location" value={form.location} onChange={setField} />
            <FormField
              label="Application URL"
              name="applicationUrl"
              type="url"
              value={form.applicationUrl || form.link}
              onChange={setField}
            />
            <FormField
              label="Source"
              name="source"
              value={form.source}
              onChange={setField}
            />
            <FormField
              label="Source record ID"
              name="externalId"
              value={form.externalId}
              onChange={setField}
            />
            <FormField
              label="Expiry date"
              name="expiresAt"
              type="date"
              value={form.expiresAt}
              onChange={setField}
            />
            <FormField
              label="Last verified"
              name="lastVerifiedAt"
              type="date"
              value={form.lastVerifiedAt}
              onChange={setField}
            />
          </div>
          <TextFormField label="Description" name="description" value={form.description} onChange={setField} />
          <ActiveField value={form.isActive} onChange={setField} />
        </>
      );
    }

    return null;
  };

  const statusCell = (row) => (
    <span className="justify-self-start">
      <Badge tone={row.isActive === false ? 'neutral' : 'success'}>
        {row.isActive === false ? 'Inactive' : 'Active'}
      </Badge>
    </span>
  );

  const renderRow = (row) => {
    if (section === 'streams') {
      return (
        <>
          <Meta label="Description" value={row.description} />
          <Meta label="Slug" value={row.slug} />
          {statusCell(row)}
        </>
      );
    }
    if (section === 'substreams') {
      return (
        <>
          <Meta label="Branch" value={row.stream?.name} />
          <Meta label="Skills" value={(row.skills || []).join(', ')} />
          <Meta label="Slug" value={row.slug} />
          {statusCell(row)}
        </>
      );
    }
    if (section === 'roles') {
      return (
        <>
          <Meta label="Specialization" value={row.subDomain?.name} />
          <Meta label="Required skills" value={toCsv(row.requiredSkills?.length ? row.requiredSkills : row.skills)} />
          <Meta label="Preferred skills" value={toCsv(row.preferredSkills)} />
          {statusCell(row)}
        </>
      );
    }
    if (section === 'courses') {
      const accessParts = [row.type || 'Unknown'];
      if (row.type === 'Paid' && row.amount != null) {
        accessParts.push(`${row.amount} ${row.currency || ''}`.trim());
      }
      return (
        <>
          <Meta label="Provider" value={row.provider} />
          <Meta label="Access" value={accessParts.join(' · ')} />
          <Meta label="Level" value={row.level} />
          {statusCell(row)}
        </>
      );
    }
    if (section === 'certifications') {
      return (
        <>
          <Meta label="Issuer" value={row.issuer} />
          <Meta label="Specialization" value={row.subDomain?.name} />
          <Meta label="Verification" value={row.verificationStatus || 'unverified'} />
          {statusCell(row)}
        </>
      );
    }
    if (section === 'jobs') {
      return (
        <>
          <Meta label="Role" value={row.role?.title} />
          <Meta label="Salary" value={row.salaryRange ? `${row.salaryRange} ${row.currency || ''}` : 'Not listed'} />
          <Meta label="Expiry" value={row.expiresAt ? new Date(row.expiresAt).toLocaleDateString() : 'Not set'} />
          {statusCell(row)}
        </>
      );
    }
    return (
      <>
        <Meta label="Action" value={row.action} />
        <Meta label="Type" value={row.entityType} />
        <Meta label="Actor" value={row.actor?.name} />
        <Meta label="Date" value={new Date(row.createdAt).toLocaleString()} />
      </>
    );
  };

  const currentSection = sections.find((item) => item.id === section);
  const title = currentSection?.label || 'Catalogue';
  const SectionIcon = currentSection?.icon || BookOpen;
  const isAudit = section === 'audit';

  return (
    <section className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">Catalogue management</h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">
          Maintain branches, learning paths, credentials, resources and opportunities. Changes are live for students
          as soon as they are saved.
        </p>
      </div>

      <div className="flex gap-5 overflow-x-auto border-b border-line">
        {sections.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setPage(1);
                setEditing(null);
                setEditorOpen(false);
                setSaveError('');
              }}
              aria-current={section === item.id ? 'true' : undefined}
              className={cx(
                'inline-flex shrink-0 items-center gap-2 border-b-2 pb-2.5 text-[13px] font-medium transition-colors',
                section === item.id
                  ? 'border-forest text-forest'
                  : 'border-transparent text-muted hover:border-line hover:text-ink'
              )}
            >
              <Icon size={15} aria-hidden="true" /> {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-semibold tracking-tight text-ink">{title}</h3>
          <p className="mt-0.5 text-xs text-faint">
            {isAudit ? 'Recorded catalogue changes, newest first.' : 'Search, filter and manage records in this section.'}
          </p>
        </div>
        {!isAudit ? (
          <Button icon={Plus} onClick={startCreate}>
            Add {singularLabels[section]}
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint"
            aria-hidden="true"
          />
          <label htmlFor="catalogue-search" className="sr-only">
            Search {title.toLowerCase()}
          </label>
          <Input
            id="catalogue-search"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={`Search ${title.toLowerCase()}`}
            className="pl-10"
          />
        </div>
        {!isAudit ? (
          <div className="sm:w-44">
            <label htmlFor="catalogue-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="catalogue-status-filter"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className={selectClass}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        ) : null}
      </div>

      {successMessage ? (
        <Alert tone="success" onDismiss={() => setSuccessMessage('')}>
          {successMessage}
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error" onDismiss={() => setError('')}>
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              void loadRows();
              void loadReferences();
            }}
            className="font-medium underline underline-offset-4 hover:text-ink"
          >
            Try again
          </button>
        </Alert>
      ) : null}

      {loading ? (
        <div className="overflow-hidden border-y border-line" aria-label="Loading catalogue records">
          <div className="border-b border-line bg-raised/70 px-4 py-3">
            <Skeleton className="h-3 w-40" />
          </div>
          <div className="divide-y divide-line/70">
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
                <div className="space-y-2">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={SectionIcon}
          title="No matching records"
          description={
            search.trim()
              ? `Nothing in ${title.toLowerCase()} matched “${search.trim()}”. Try a different search or status filter.`
              : `No records have been added to ${title.toLowerCase()} yet.`
          }
          action={
            !isAudit ? (
              <Button variant="secondary" size="sm" icon={Plus} onClick={startCreate}>
                Add {singularLabels[section]}
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-y-auto border-y border-line">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-line bg-raised/70 text-[11px] uppercase tracking-[0.1em] text-faint">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Record</th>
                  <th scope="col" className="px-4 py-3 font-medium">Details</th>
                  {!isAudit ? (
                    <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {rows.map((row) => (
                  <tr key={row._id} className="align-top transition-colors hover:bg-ink/[0.02]">
                    <td className="px-4 py-4">
                      <div className="font-medium text-ink">{displayName(section, row)}</div>
                      {row.slug ? <div className="mt-1 text-xs text-faint">{row.slug}</div> : null}
                    </td>
                    <td className="px-4 py-4">
                      <div className="grid gap-1.5 sm:grid-cols-2">{renderRow(row)}</div>
                    </td>
                    {!isAudit ? (
                      <td className="px-4 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            title="Edit record"
                            aria-label={`Edit ${displayName(section, row)}`}
                            onClick={() => startEdit(row)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:border-forest/35 hover:bg-ink/[0.04] hover:text-ink"
                          >
                            <Edit size={15} aria-hidden="true" />
                          </button>
                          {row.isActive !== false ? (
                            <button
                              type="button"
                              title="Deactivate record"
                              aria-label={`Deactivate ${displayName(section, row)}`}
                              onClick={() => {
                                setSuccessMessage('');
                                setDeactivateTarget(row);
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:border-clay/40 hover:bg-clay/10 hover:text-clay"
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm text-muted">
          {pagination.total} records · page {pagination.page} of {Math.max(pagination.pages, 1)}
        </span>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= Math.max(pagination.pages, 1) || loading}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </Button>
        </div>
      </div>

      {editing !== null && !editorOpen ? (
        <p className="text-xs text-faint">
          Editing a catalogue record. Change Active in the editor to reactivate or deactivate it.
        </p>
      ) : null}

      {editorOpen && form && section !== 'audit' ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/45 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeEditor();
          }}
        >
          <dialog
            open
            aria-modal="true"
            aria-labelledby="catalogue-editor-title"
            className="m-0 flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-card border border-line bg-panel p-0 text-ink shadow-panel sm:rounded-card"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-forest">Catalogue</p>
                <h3 id="catalogue-editor-title" className="mt-0.5 font-display text-xl font-semibold tracking-tight text-ink">
                  {editing ? 'Edit' : 'Add'} {singularLabels[section]}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Close editor"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-muted transition-colors hover:bg-ink/[0.05] hover:text-ink"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-5">
                {saveError ? (
                  <Alert tone="error" onDismiss={() => setSaveError('')}>
                    {saveError}
                  </Alert>
                ) : null}
                {renderFields()}
              </div>
              <div className="flex flex-wrap justify-end gap-2.5 border-t border-line bg-raised/60 px-5 py-4">
                <Button type="button" variant="secondary" onClick={closeEditor} disabled={saving}>
                  Cancel
                </Button>
                <Button type="submit" loading={saving}>
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Create record'}
                </Button>
              </div>
            </form>
          </dialog>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title={`Deactivate this ${singularLabels[section] || 'record'}?`}
        description={
          deactivateTarget
            ? `Deactivate “${displayName(section, deactivateTarget)}”? Existing student progress and applications will be retained.`
            : ''
        }
        confirmLabel="Deactivate"
        cancelLabel="Cancel"
        tone="danger"
        loading={deactivating}
        onConfirm={() => void confirmDeactivate()}
        onCancel={closeDeactivateDialog}
      />
    </section>
  );
};

export default CatalogueManagement;
