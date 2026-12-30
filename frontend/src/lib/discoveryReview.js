import { friendlyError } from './styles.js';

export const ADMIN_DISCOVERY_PATH = '/admin/discovery';
export const DISCOVERY_PAGE_SIZE = 10;
export const ROLE_PAGE_SIZE = 8;
export const MAX_TITLE_LENGTH = 180;
export const MAX_COMPANY_LENGTH = 180;
export const MAX_DESCRIPTION_LENGTH = 8000;
export const MAX_LOCATION_LENGTH = 180;
export const MAX_SALARY_LENGTH = 120;
export const MAX_LIST_ITEMS = 50;
export const MAX_LIST_ITEM_LENGTH = 100;
export const MAX_NOTE_LENGTH = 500;

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

export const EMPTY_DISCOVERY_FILTERS = {
  approvalStatus: '',
  source: '',
  provider: '',
  q: '',
};

export const REVIEW_FIELD_LABELS = {
  title: 'Job title',
  company: 'Company',
  description: 'Description',
  location: 'Location',
  salaryRange: 'Salary range',
  currency: 'Currency',
  requirements: 'Requirements',
  preferredSkills: 'Preferred skills',
  applicationUrl: 'Application URL',
  expiresAt: 'Expiry date',
};

export const reviewFormFromRecord = (record) => {
  const effective = record?.effectiveValues || {};
  return {
    title: effective.title || '',
    company: effective.company || '',
    description: effective.description || '',
    location: effective.location || '',
    salaryRange: effective.salaryRange || '',
    currency: effective.currency || '',
    requirementsText: Array.isArray(effective.requirements) ? effective.requirements.join('\n') : '',
    preferredSkillsText: Array.isArray(effective.preferredSkills) ? effective.preferredSkills.join('\n') : '',
    applicationUrl: effective.applicationUrl || '',
    expiresAt: toDateInput(effective.expiresAt),
    note: '',
  };
};

export const buildDiscoveryQuery = (filters = EMPTY_DISCOVERY_FILTERS, page = 1, limit = DISCOVERY_PAGE_SIZE) => {
  const params = {
    page: Math.max(1, Number(page) || 1),
    limit: Math.min(100, Math.max(1, Number(limit) || DISCOVERY_PAGE_SIZE)),
  };

  if (filters.approvalStatus && APPROVAL_STATUSES.includes(filters.approvalStatus)) {
    params.approvalStatus = filters.approvalStatus;
  }
  if (filters.source) params.source = filters.source;
  if (typeof filters.provider === 'string' && filters.provider.trim()) {
    params.provider = filters.provider.trim().slice(0, 120);
  }
  if (typeof filters.q === 'string' && filters.q.trim()) {
    params.q = filters.q.trim().slice(0, 200);
  }

  return params;
};

export const hasActiveFilters = (filters = EMPTY_DISCOVERY_FILTERS) =>
  Boolean(filters.approvalStatus || filters.source || filters.provider?.trim() || filters.q?.trim());

export const recordIsPublished = (record) =>
  Boolean(record?.publishedJobId || record?.publish?.jobId);

export const publishedJobIdOf = (record) => record?.publishedJobId || record?.publish?.jobId || null;

export const getAvailableActions = (record) => {
  const published = recordIsPublished(record);
  const status = record?.approvalStatus;

  return {
    published,
    canApprove: !published && status === 'pending',
    canReject: !published && (status === 'pending' || status === 'approved'),
    canReconsider: !published && status === 'rejected',
    canEdit: !published && (status === 'pending' || status === 'approved'),
    canPublish: !published && status === 'approved',
  };
};

export const overviewItems = (counts = {}) => [
  {
    key: 'pending',
    label: 'Pending',
    value: finiteCount(counts.pending),
    hint: 'Awaiting review',
  },
  {
    key: 'approved',
    label: 'Approved',
    value: finiteCount(counts.approved),
    hint: 'Ready to publish',
  },
  {
    key: 'rejected',
    label: 'Rejected',
    value: finiteCount(counts.rejected),
    hint: 'Can be reconsidered',
  },
  {
    key: 'published',
    label: 'Published',
    value: finiteCount(counts.published),
    hint: 'Not exposed by the current API',
  },
];

export const finiteCount = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const displayValue = (value, fallback = 'Not provided') => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string' && !value.trim()) return fallback;
  if (Array.isArray(value)) return value.length ? value.join(', ') : fallback;
  return value;
};

export const providerValue = (record, field) => record?.providerValues?.[field];

export const effectiveValue = (record, field) => {
  const effective = record?.effectiveValues;
  if (effective && Object.prototype.hasOwnProperty.call(effective, field)) return effective[field];
  return providerValue(record, field);
};

export const isAdminEdited = (record, field) =>
  Boolean(record?.adminEdits && Object.prototype.hasOwnProperty.call(record.adminEdits, field));

export const formatSalary = (record) => {
  const salary = effectiveValue(record, 'salaryRange');
  const currency = effectiveValue(record, 'currency');
  if (!salary && !currency) return 'Not provided';
  return [salary, currency].filter(Boolean).join(' · ');
};

export const formatEmploymentType = (record) => {
  const metadata = record?.metadata || {};
  const raw = metadata.employmentTypeRaw || metadata.employmentType;
  if (Array.isArray(raw) && raw.length) return raw.join(', ');
  if (typeof raw === 'string' && raw.trim()) return raw;
  return 'Not provided';
};

export const formatIndustry = (record) => {
  const industry = record?.metadata?.industry;
  if (Array.isArray(industry) && industry.length) return industry.join(', ');
  if (typeof industry === 'string' && industry.trim()) return industry;
  return 'Not provided';
};

export const formatSkills = (record) => {
  const effective = effectiveValue(record, 'preferredSkills');
  if (Array.isArray(effective) && effective.length) return effective.join(', ');
  const provider = record?.skills;
  if (Array.isArray(provider) && provider.length) return provider.join(', ');
  return 'Not provided';
};

export const safeHttpUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    if (url.username || url.password) return '';
    return url.toString();
  } catch {
    return '';
  }
};

export const sourceDisplayName = (record) => {
  const source = record?.provenance?.source;
  if (source && typeof source === 'object') {
    return source.sourceName || source.name || 'Source not provided';
  }
  return record?.provenance?.provider || record?.provider || 'Not provided';
};

export const formatDateValue = (value) => {
  if (!value) return 'Not provided';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not provided';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

export const formatDateTime = (value) => {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const toDateInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

export const parseListText = (text) => {
  if (typeof text !== 'string') return [];
  return text
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
};

const normalizeComparable = (value) => (typeof value === 'string' ? value.trim() : value ?? '');

const sameList = (left = [], right = []) =>
  left.length === right.length && left.every((item, index) => item.toLowerCase() === right[index].toLowerCase());

export const buildReviewPayload = (record, form) => {
  const baseline = reviewFormFromRecord(record);
  const payload = {};
  const changedFields = [];

  const setText = (field, formKey, baselineKey = formKey) => {
    const next = normalizeComparable(form[formKey]);
    const previous = normalizeComparable(baseline[baselineKey]);
    if (next === previous) return;
    payload[field] = next || null;
    changedFields.push(field);
  };

  setText('title', 'title');
  setText('company', 'company');
  setText('description', 'description');
  setText('location', 'location');
  setText('salaryRange', 'salaryRange');
  setText('currency', 'currency');
  setText('applicationUrl', 'applicationUrl');
  setText('expiresAt', 'expiresAt');

  const baselineRequirements = parseListText(baseline.requirementsText);
  const nextRequirements = parseListText(form.requirementsText);
  if (!sameList(baselineRequirements, nextRequirements)) {
    payload.requirements = nextRequirements.length ? nextRequirements : null;
    changedFields.push('requirements');
  }

  const baselinePreferred = parseListText(baseline.preferredSkillsText);
  const nextPreferred = parseListText(form.preferredSkillsText);
  if (!sameList(baselinePreferred, nextPreferred)) {
    payload.preferredSkills = nextPreferred.length ? nextPreferred : null;
    changedFields.push('preferredSkills');
  }

  const note = normalizeComparable(form.note);
  if (note) payload.note = note;

  return { payload, changedFields, note };
};

export const validateReviewForm = (form) => {
  const errors = [];

  if (!form.title.trim()) errors.push('Job title is required.');
  else if (form.title.trim().length > MAX_TITLE_LENGTH) {
    errors.push(`Job title must not exceed ${MAX_TITLE_LENGTH} characters.`);
  }

  if (!form.company.trim()) errors.push('Company is required.');
  else if (form.company.trim().length > MAX_COMPANY_LENGTH) {
    errors.push(`Company must not exceed ${MAX_COMPANY_LENGTH} characters.`);
  }

  if (form.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.push(`Description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.`);
  }

  if (form.location.trim().length > MAX_LOCATION_LENGTH) {
    errors.push(`Location must not exceed ${MAX_LOCATION_LENGTH} characters.`);
  }

  if (form.salaryRange.trim().length > MAX_SALARY_LENGTH) {
    errors.push(`Salary range must not exceed ${MAX_SALARY_LENGTH} characters.`);
  }

  if (form.currency.trim() && !/^[A-Za-z]{3}$/.test(form.currency.trim())) {
    errors.push('Currency must be a 3-letter code.');
  }

  for (const [key, label] of [
    ['requirementsText', 'Requirements'],
    ['preferredSkillsText', 'Preferred skills'],
  ]) {
    const values = parseListText(form[key]);
    if (values.length > MAX_LIST_ITEMS) {
      errors.push(`${label} must contain at most ${MAX_LIST_ITEMS} entries.`);
    }
    if (values.some((value) => value.length > MAX_LIST_ITEM_LENGTH)) {
      errors.push(`${label} entries must not exceed ${MAX_LIST_ITEM_LENGTH} characters.`);
    }
  }

  if (form.applicationUrl.trim()) {
    const urlError = validateHttpUrl(form.applicationUrl.trim());
    if (urlError) errors.push(`Application URL ${urlError}.`);
  }

  if (form.expiresAt.trim()) {
    const date = new Date(form.expiresAt);
    if (Number.isNaN(date.getTime())) errors.push('Expiry date must be a valid date.');
  }

  if (form.note.trim().length > MAX_NOTE_LENGTH) {
    errors.push(`Review note must not exceed ${MAX_NOTE_LENGTH} characters.`);
  }

  return errors;
};

export const hasReviewChanges = (record, form) => {
  const { payload } = buildReviewPayload(record, form);
  return Object.keys(payload).length > 0;
};

const validateHttpUrl = (value) => {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return 'must use http or https';
    if (url.username || url.password) return 'must not contain credentials';
    return '';
  } catch {
    return 'must be a valid URL';
  }
};

export const publishBlockingReasons = (record, now = new Date()) => {
  const reasons = [];
  if (!record) return ['No discovery record is selected.'];
  if (recordIsPublished(record)) reasons.push('This record is already published.');
  if (record.approvalStatus !== 'approved') reasons.push('Approve the record before publishing.');

  if (!effectiveValue(record, 'title')) reasons.push('A job title is required.');
  if (!effectiveValue(record, 'company')) reasons.push('A company is required.');

  const sourceUrl = record.externalUrl || record.provenance?.originalListingUrl;
  if (!sourceUrl) reasons.push('A valid original listing URL is required.');
  else {
    const error = validateHttpUrl(sourceUrl);
    if (error) reasons.push(`The original listing URL ${error}.`);
  }

  const applicationUrl = effectiveValue(record, 'applicationUrl');
  if (applicationUrl) {
    const error = validateHttpUrl(applicationUrl);
    if (error) reasons.push(`The application URL ${error}.`);
  }

  const expiresAt = effectiveValue(record, 'expiresAt');
  if (expiresAt) {
    const expiry = new Date(expiresAt);
    if (Number.isNaN(expiry.getTime())) reasons.push('The expiry date is invalid.');
    else if (expiry.getTime() <= now.getTime()) reasons.push('The listing has expired.');
  }

  return reasons;
};

export const friendlyDiscoveryError = (error, fallback = 'The discovery request could not be completed.') => {
  const status = error?.response?.status;
  if (status === 401) return 'Your session has expired. Sign in again as an administrator.';
  if (status === 403) return 'Administrator access is required to review discovery records.';
  if (status === 404) {
    return error?.response?.data?.message || 'The discovery record could not be found. It may have been removed.';
  }
  if (status === 409) {
    return error?.response?.data?.message || 'This action conflicts with the current record state. Refresh and try again.';
  }
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return 'The request timed out. The action may still have completed; refresh the record before retrying.';
  }
  if (error?.code === 'ERR_NETWORK') {
    return 'Cannot reach the OneEdu API. Check that the backend server is running.';
  }
  return friendlyError(error, fallback);
};

export const publishOutcomeMessage = (result) => {
  const jobId = result?.job?._id || result?.job?.id || result?.record?.publishedJobId;
  if (result?.alreadyPublished) {
    return jobId
      ? `This discovery record was already published. Linked Job: ${jobId}.`
      : 'This discovery record was already published.';
  }
  return jobId
    ? `Published to the student job catalogue as Job ${jobId}.`
    : 'Published to the student job catalogue.';
};

export const AUDIT_ACTION_LABELS = {
  discovered: 'Discovered',
  approved: 'Approved',
  rejected: 'Rejected',
  reconsidered: 'Reconsidered',
  reviewed: 'Review edited',
  published: 'Published',
};

export const auditActionLabel = (action) => AUDIT_ACTION_LABELS[action] || action || 'Recorded';

export const auditActionTone = (action) => {
  if (action === 'approved' || action === 'published') return 'success';
  if (action === 'rejected') return 'danger';
  if (action === 'reconsidered') return 'warning';
  if (action === 'discovered') return 'info';
  return 'neutral';
};

export const auditActorLabel = (entry) => {
  if (!entry?.actor) return 'Provider sync / system';
  return `Actor ID: ${entry.actor}`;
};

export const roleDisplayName = (role) => role?.title || 'Untitled role';

export const roleContext = (role) => {
  const subDomain = role?.subDomain;
  if (!subDomain || typeof subDomain !== 'object') return 'No specialization listed';
  const stream = subDomain.stream && typeof subDomain.stream === 'object' ? subDomain.stream.name : null;
  return [subDomain.name, stream].filter(Boolean).join(' · ') || 'No specialization listed';
};

export const roleIsActive = (role) => role?.isActive !== false;
