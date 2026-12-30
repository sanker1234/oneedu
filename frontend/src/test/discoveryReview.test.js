import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_DISCOVERY_FILTERS,
  auditActionLabel,
  auditActorLabel,
  buildDiscoveryQuery,
  buildReviewPayload,
  displayValue,
  effectiveValue,
  formatEmploymentType,
  formatSalary,
  friendlyDiscoveryError,
  getAvailableActions,
  hasActiveFilters,
  hasReviewChanges,
  isAdminEdited,
  overviewItems,
  providerValue,
  publishBlockingReasons,
  publishOutcomeMessage,
  publishedJobIdOf,
  recordIsPublished,
  reviewFormFromRecord,
  roleContext,
  roleDisplayName,
  roleIsActive,
  safeHttpUrl,
  sourceDisplayName,
  validateReviewForm,
} from '../lib/discoveryReview.js';

const FUTURE = '2099-01-01T00:00:00.000Z';

const makeRecord = (overrides = {}) => {
  const providerValues = {
    title: 'Frontend Engineer',
    company: 'Acme Labs',
    description: 'Build accessible interfaces.',
    location: 'Remote',
    salaryRange: '$100k - $120k',
    currency: 'USD',
    requirements: ['React', 'Accessibility'],
    preferredSkills: ['TypeScript'],
    applicationUrl: 'https://example.com/apply',
    expiresAt: FUTURE,
    externalUrl: 'https://example.com/jobs/1',
    externalId: 'ext-1',
    providerName: 'jobicy',
    providerId: 'jobicy',
    source: 'jobicy',
  };

  return {
    _id: 'rec-1',
    title: providerValues.title,
    provider: 'jobicy',
    approvalStatus: 'pending',
    externalUrl: providerValues.externalUrl,
    externalId: 'ext-1',
    discoveredDate: '2026-01-02T00:00:00.000Z',
    publishedDate: '2026-01-01T00:00:00.000Z',
    metadata: {
      companyName: 'Acme Labs',
      employmentTypeRaw: ['Full-time'],
      providerId: 'jobicy',
    },
    providerValues,
    effectiveValues: { ...providerValues },
    adminEdits: {},
    provenance: {
      provider: 'jobicy',
      providerId: 'jobicy',
      externalId: 'ext-1',
      originalListingUrl: providerValues.externalUrl,
      discoveredDate: '2026-01-02T00:00:00.000Z',
      fetchedAt: '2026-01-02T00:05:00.000Z',
      source: { _id: 'src-1', sourceName: 'Jobicy sync' },
    },
    review: null,
    publish: null,
    publishedJobId: null,
    auditHistory: [],
    duplicateWarnings: [],
    ...overrides,
  };
};

test('buildDiscoveryQuery keeps pagination bounded and only sends supported filters', () => {
  assert.deepEqual(buildDiscoveryQuery(EMPTY_DISCOVERY_FILTERS, 1, 10), { page: 1, limit: 10 });

  assert.deepEqual(
    buildDiscoveryQuery(
      { approvalStatus: 'approved', source: 'src-1', provider: '  jobicy  ', q: '  frontend  ' },
      2,
      25
    ),
    { page: 2, limit: 25, approvalStatus: 'approved', source: 'src-1', provider: 'jobicy', q: 'frontend' }
  );

  assert.deepEqual(
    buildDiscoveryQuery({ approvalStatus: 'published', source: '', provider: '   ', q: '' }, 0, 1000),
    { page: 1, limit: 100 }
  );
});

test('hasActiveFilters detects every supported filter', () => {
  assert.equal(hasActiveFilters(EMPTY_DISCOVERY_FILTERS), false);
  assert.equal(hasActiveFilters({ ...EMPTY_DISCOVERY_FILTERS, q: 'acme' }), true);
  assert.equal(hasActiveFilters({ ...EMPTY_DISCOVERY_FILTERS, approvalStatus: 'pending' }), true);
  assert.equal(hasActiveFilters({ ...EMPTY_DISCOVERY_FILTERS, source: 'src-1' }), true);
  assert.equal(hasActiveFilters({ ...EMPTY_DISCOVERY_FILTERS, provider: 'jobicy' }), true);
  assert.equal(hasActiveFilters({ ...EMPTY_DISCOVERY_FILTERS, q: '   ' }), false);
});

test('available actions follow approval and publication state without publishing on approval', () => {
  assert.deepEqual(getAvailableActions(makeRecord({ approvalStatus: 'pending' })), {
    published: false,
    canApprove: true,
    canReject: true,
    canReconsider: false,
    canEdit: true,
    canPublish: false,
  });

  assert.deepEqual(getAvailableActions(makeRecord({ approvalStatus: 'approved' })), {
    published: false,
    canApprove: false,
    canReject: true,
    canReconsider: false,
    canEdit: true,
    canPublish: true,
  });

  assert.deepEqual(getAvailableActions(makeRecord({ approvalStatus: 'rejected' })), {
    published: false,
    canApprove: false,
    canReject: false,
    canReconsider: true,
    canEdit: false,
    canPublish: false,
  });

  assert.deepEqual(
    getAvailableActions(makeRecord({ approvalStatus: 'approved', publishedJobId: 'job-1' })),
    {
      published: true,
      canApprove: false,
      canReject: false,
      canReconsider: false,
      canEdit: false,
      canPublish: false,
    }
  );
});

test('publication helpers detect both linkage fields', () => {
  assert.equal(recordIsPublished(makeRecord()), false);
  assert.equal(recordIsPublished(makeRecord({ publishedJobId: 'job-1' })), true);
  assert.equal(recordIsPublished(makeRecord({ publish: { jobId: 'job-2' } })), true);
  assert.equal(publishedJobIdOf(makeRecord({ publishedJobId: 'job-1' })), 'job-1');
  assert.equal(publishedJobIdOf(makeRecord({ publish: { jobId: 'job-2' } })), 'job-2');
  assert.equal(publishedJobIdOf(makeRecord()), null);
});

test('overview items never invent a published count', () => {
  const items = overviewItems({ pending: 4, approved: 2, rejected: 1, published: null });
  assert.deepEqual(
    items.map((item) => [item.key, item.value]),
    [
      ['pending', 4],
      ['approved', 2],
      ['rejected', 1],
      ['published', null],
    ]
  );

  const missing = overviewItems();
  assert.deepEqual(
    missing.map((item) => item.value),
    [null, null, null, null]
  );
});

test('provider values, effective values and admin edit markers stay distinct', () => {
  const record = makeRecord({
    effectiveValues: { ...makeRecord().effectiveValues, title: 'Senior Frontend Engineer' },
    adminEdits: { title: 'Senior Frontend Engineer' },
  });

  assert.equal(providerValue(record, 'title'), 'Frontend Engineer');
  assert.equal(effectiveValue(record, 'title'), 'Senior Frontend Engineer');
  assert.equal(isAdminEdited(record, 'title'), true);
  assert.equal(isAdminEdited(record, 'company'), false);
  assert.equal(displayValue(''), 'Not provided');
  assert.equal(displayValue(null), 'Not provided');
  assert.equal(displayValue(['A', 'B']), 'A, B');
  assert.equal(sourceDisplayName(record), 'Jobicy sync');
});

test('format helpers present readable fallbacks', () => {
  const record = makeRecord();
  assert.equal(formatSalary(record), '$100k - $120k · USD');
  assert.equal(formatEmploymentType(record), 'Full-time');
  assert.equal(formatSalary(makeRecord({ providerValues: {}, effectiveValues: {} })), 'Not provided');
  assert.equal(formatEmploymentType(makeRecord({ metadata: {} })), 'Not provided');
});

test('safeHttpUrl only accepts credential-free http(s) URLs', () => {
  assert.equal(safeHttpUrl('https://example.com/jobs/1'), 'https://example.com/jobs/1');
  assert.equal(safeHttpUrl('http://example.com'), 'http://example.com/');
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('https://user:pass@example.com'), '');
  assert.equal(safeHttpUrl('not a url'), '');
  assert.equal(safeHttpUrl(''), '');
});

test('review form uses effective values and builds a minimal changed-field payload', () => {
  const record = makeRecord();
  const form = reviewFormFromRecord(record);

  assert.equal(form.title, 'Frontend Engineer');
  assert.equal(form.requirementsText, 'React\nAccessibility');
  assert.equal(form.preferredSkillsText, 'TypeScript');
  assert.equal(form.expiresAt, '2099-01-01');
  assert.equal(hasReviewChanges(record, form), false);

  const changed = {
    ...form,
    title: '  Staff Frontend Engineer  ',
    location: '',
    requirementsText: 'React\nTesting',
    note: 'Clarified title',
  };
  const { payload, changedFields, note } = buildReviewPayload(record, changed);

  assert.deepEqual(payload, {
    title: 'Staff Frontend Engineer',
    location: null,
    requirements: ['React', 'Testing'],
    note: 'Clarified title',
  });
  assert.deepEqual(changedFields.sort(), ['location', 'requirements', 'title']);
  assert.equal(note, 'Clarified title');
  assert.equal(hasReviewChanges(record, changed), true);
});

test('review form does not send unchanged list values with casing differences', () => {
  const record = makeRecord();
  const form = { ...reviewFormFromRecord(record), requirementsText: 'react, accessibility' };
  const { payload } = buildReviewPayload(record, form);
  assert.deepEqual(payload, {});
});

test('review validation mirrors backend constraints', () => {
  const base = reviewFormFromRecord(makeRecord());

  assert.deepEqual(validateReviewForm(base), []);
  assert.ok(validateReviewForm({ ...base, title: '  ' }).some((error) => error.includes('Job title')));
  assert.ok(validateReviewForm({ ...base, company: '' }).some((error) => error.includes('Company')));
  assert.ok(validateReviewForm({ ...base, currency: 'US' }).some((error) => error.includes('3-letter')));
  assert.ok(
    validateReviewForm({ ...base, applicationUrl: 'javascript:alert(1)' }).some((error) =>
      error.includes('Application URL')
    )
  );
  assert.ok(
    validateReviewForm({ ...base, expiresAt: 'not-a-date' }).some((error) => error.includes('Expiry date'))
  );
  assert.ok(
    validateReviewForm({ ...base, note: 'x'.repeat(501) }).some((error) => error.includes('Review note'))
  );
  assert.ok(
    validateReviewForm({ ...base, requirementsText: Array.from({ length: 51 }, (_, i) => `r${i}`).join('\n') }).some(
      (error) => error.includes('Requirements')
    )
  );
});

test('publish blocking reasons enforce approval, required fields, URLs and expiry', () => {
  const now = new Date('2026-06-01T00:00:00.000Z');
  const approved = makeRecord({ approvalStatus: 'approved' });
  assert.deepEqual(publishBlockingReasons(approved, now), []);

  assert.ok(
    publishBlockingReasons(makeRecord({ approvalStatus: 'pending' }), now).some((reason) =>
      reason.includes('Approve')
    )
  );

  assert.ok(
    publishBlockingReasons(makeRecord({ approvalStatus: 'approved', publishedJobId: 'job-1' }), now).some(
      (reason) => reason.includes('already published')
    )
  );

  assert.ok(
    publishBlockingReasons(
      makeRecord({
        approvalStatus: 'approved',
        effectiveValues: { ...approved.effectiveValues, title: '', company: '' },
      }),
      now
    ).some((reason) => reason.includes('title'))
  );

  assert.ok(
    publishBlockingReasons(
      makeRecord({ approvalStatus: 'approved', externalUrl: 'ftp://example.com/job' }),
      now
    ).some((reason) => reason.includes('original listing URL'))
  );

  assert.ok(
    publishBlockingReasons(
      makeRecord({
        approvalStatus: 'approved',
        effectiveValues: { ...approved.effectiveValues, expiresAt: '2020-01-01T00:00:00.000Z' },
      }),
      now
    ).some((reason) => reason.includes('expired'))
  );
});

test('publish outcome messages distinguish new and already-published results', () => {
  assert.equal(
    publishOutcomeMessage({ job: { _id: 'job-1' }, alreadyPublished: false }),
    'Published to the student job catalogue as Job job-1.'
  );
  assert.equal(
    publishOutcomeMessage({ job: { _id: 'job-1' }, alreadyPublished: true }),
    'This discovery record was already published. Linked Job: job-1.'
  );
  assert.equal(publishOutcomeMessage({ alreadyPublished: true }), 'This discovery record was already published.');
});

test('HTTP errors map to understandable administrator feedback', () => {
  assert.match(friendlyDiscoveryError({ response: { status: 401 } }), /session has expired/i);
  assert.match(friendlyDiscoveryError({ response: { status: 403 } }), /Administrator access/i);
  assert.equal(
    friendlyDiscoveryError({ response: { status: 404, data: { message: 'Discovered job not found' } } }),
    'Discovered job not found'
  );
  assert.equal(
    friendlyDiscoveryError({ response: { status: 409, data: { message: 'Discovery record must be approved before publishing' } } }),
    'Discovery record must be approved before publishing'
  );
  assert.match(friendlyDiscoveryError({ code: 'ECONNABORTED' }), /timed out/i);
  assert.match(friendlyDiscoveryError({ code: 'ERR_NETWORK' }), /Cannot reach/i);
});

test('audit and role helpers present actual values and safe fallbacks', () => {
  assert.equal(auditActionLabel('discovered'), 'Discovered');
  assert.equal(auditActionLabel('approved'), 'Approved');
  assert.equal(auditActionLabel('rejected'), 'Rejected');
  assert.equal(auditActionLabel('reconsidered'), 'Reconsidered');
  assert.equal(auditActionLabel('reviewed'), 'Review edited');
  assert.equal(auditActionLabel('published'), 'Published');
  assert.equal(auditActorLabel({ actor: 'admin-1' }), 'Actor ID: admin-1');
  assert.equal(auditActorLabel({}), 'Provider sync / system');

  assert.equal(roleDisplayName({ title: 'Data Analyst' }), 'Data Analyst');
  assert.equal(roleDisplayName({}), 'Untitled role');
  assert.equal(
    roleContext({ subDomain: { name: 'Analytics', stream: { name: 'Computer Science' } } }),
    'Analytics · Computer Science'
  );
  assert.equal(roleContext({}), 'No specialization listed');
  assert.equal(roleIsActive({ isActive: true }), true);
  assert.equal(roleIsActive({ isActive: false }), false);
  assert.equal(roleIsActive({}), true);
});
