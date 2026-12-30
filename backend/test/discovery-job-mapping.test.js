const test = require('node:test');
const assert = require('node:assert/strict');

const mapping = require('../utils/discoveryJobMapping');

function makeRecord(overrides = {}) {
  return {
    title: 'Frontend Developer',
    description: 'Build accessible web applications.',
    skills: ['JavaScript', 'React'],
    provider: 'Jobicy',
    externalId: '1001',
    externalUrl: 'https://jobicy.com/jobs/1001-frontend-developer',
    publishedDate: new Date('2026-01-02T03:04:05Z'),
    discoveredDate: new Date('2026-01-03T00:00:00Z'),
    approvalStatus: 'pending',
    isActive: false,
    metadata: {
      providerId: 'jobicy',
      companyName: 'Acme Corp',
      location: 'Anywhere',
      salaryRaw: '1000-2000 USD monthly',
      salaryCurrency: 'USD',
      expiryDate: '2099-02-01T00:00:00.000Z',
      applicationUrl: null,
      fetchedAt: '2026-01-03T00:00:00.000Z'
    },
    ...overrides
  };
}

test('sanitizePlainText removes scripts/styles/unsafe markup and encoded payloads', () => {
  const html = [
    '<!-- hidden -->',
    '<style>body{display:none}</style>',
    '<script>alert("xss")</script>',
    '<iframe src="https://evil.example.test">frame</iframe>',
    '<p>Build <strong>great</strong> products.</p>',
    '<ul><li>JavaScript</li><li>React</li></ul>',
    '<img src="x" onerror="alert(1)">'
  ].join('');

  const text = mapping.sanitizePlainText(html);
  assert.match(text, /Build great products\./);
  assert.match(text, /JavaScript/);
  assert.match(text, /React/);
  assert.doesNotMatch(text, /alert|display:none|iframe|onerror|hidden/i);
  assert.doesNotMatch(text, /<[^>]+>/);

  const encoded = mapping.sanitizePlainText('&lt;script&gt;alert(1)&lt;/script&gt;Safe text');
  assert.equal(encoded, 'Safe text');
});

test('sanitizePlainText bounds description length', () => {
  const text = mapping.sanitizePlainText(`<p>${'A'.repeat(9000)}</p>`);
  assert.equal(text.length, mapping.MAX_DESCRIPTION_LENGTH);
});

test('validateReviewInput accepts supported fields and rejects protected/unknown fields', () => {
  const valid = mapping.validateReviewInput({
    title: '  Senior Frontend Developer  ',
    company: 'Acme Careers',
    description: '<p>Build <strong>safe</strong> apps.</p><script>alert(1)</script>',
    location: 'Remote',
    salaryRange: '50000-70000 USD yearly',
    currency: 'usd',
    requirements: ['JavaScript', 'React', 'javascript'],
    preferredSkills: ['TypeScript'],
    applicationUrl: 'https://careers.example.test/apply',
    expiresAt: '2099-03-04T05:06:07Z',
    note: 'Reviewed against provider listing'
  });
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.fields.title, 'Senior Frontend Developer');
  assert.equal(valid.fields.description, 'Build safe apps.');
  assert.equal(valid.fields.currency, 'USD');
  assert.deepEqual(valid.fields.requirements, ['JavaScript', 'React']);
  assert.equal(valid.fields.expiresAt, '2099-03-04T05:06:07.000Z');
  assert.equal(valid.note, 'Reviewed against provider listing');

  for (const protectedField of ['isActive', 'provider', 'source', 'externalId', 'approvalStatus', 'metadata']) {
    const result = mapping.validateReviewInput({ title: 'Valid', [protectedField]: 'override' });
    assert.ok(result.errors.some(error => error.includes(`Field "${protectedField}" cannot be edited`)));
  }
});

test('validateReviewInput rejects empty, malformed and unsafe values', () => {
  assert.ok(mapping.validateReviewInput({}).errors.some(error => /At least one review field/.test(error)));
  assert.ok(mapping.validateReviewInput({ currency: 'US' }).errors.some(error => /3-letter/.test(error)));
  assert.ok(mapping.validateReviewInput({ applicationUrl: 'javascript:alert(1)' }).errors.some(error => /applicationUrl/.test(error)));
  assert.ok(mapping.validateReviewInput({ applicationUrl: 'https://user:pass@example.test/job' }).errors.some(error => /applicationUrl/.test(error)));
  assert.ok(mapping.validateReviewInput({ expiresAt: 'not-a-date' }).errors.some(error => /expiresAt/.test(error)));
  assert.ok(mapping.validateReviewInput({ requirements: ['ok', 42] }).errors.some(error => /requirements/.test(error)));
  assert.ok(mapping.validateReviewInput({ title: 'T'.repeat(181) }).errors.some(error => /title/.test(error)));
  assert.ok(mapping.validateReviewInput({ description: '<script>alert(1)</script>' }).errors.some(error => /description/.test(error)));
  assert.ok(mapping.validateReviewInput(null).errors.length > 0);
});

test('provider values are extracted without inventing missing data', () => {
  const record = makeRecord({
    metadata: { providerId: 'jobicy', companyName: null }
  });
  const values = mapping.providerValuesFromRecord(record);

  assert.equal(values.title, 'Frontend Developer');
  assert.equal(values.company, '');
  assert.equal(values.location, '');
  assert.equal(values.salaryRange, '');
  assert.equal(values.currency, '');
  assert.deepEqual(values.requirements, []);
  assert.deepEqual(values.preferredSkills, ['JavaScript', 'React']);
  assert.equal(values.applicationUrl, record.externalUrl);
  assert.equal(values.expiresAt, null);
  assert.equal(values.source, 'jobicy');
  assert.equal(values.providerName, 'Jobicy');
});

test('effective values apply admin edits over provider values without mutating provider data', () => {
  const record = makeRecord({
    metadata: {
      providerId: 'jobicy',
      companyName: 'Acme Corp',
      location: 'Anywhere',
      salaryRaw: '1000-2000 USD monthly',
      salaryCurrency: 'USD',
      expiryDate: '2099-02-01T00:00:00.000Z',
      review: {
        editedFields: {
          title: 'Admin Curated Title',
          company: 'Admin Company',
          preferredSkills: [],
          expiresAt: '2099-05-01T00:00:00.000Z'
        }
      }
    }
  });

  const providerBefore = mapping.providerValuesFromRecord(record);
  const effective = mapping.resolveEffectiveValues(record);
  const providerAfter = mapping.providerValuesFromRecord(record);

  assert.deepEqual(providerAfter, providerBefore);
  assert.equal(effective.title, 'Admin Curated Title');
  assert.equal(effective.company, 'Admin Company');
  assert.deepEqual(effective.preferredSkills, []);
  assert.equal(effective.expiresAt, '2099-05-01T00:00:00.000Z');
  assert.equal(effective.location, 'Anywhere');
  assert.equal(effective.salaryRange, '1000-2000 USD monthly');
});

test('buildJobPayload maps only supported fields and preserves provenance', () => {
  const record = makeRecord();
  const roleId = '507f1f77bcf86cd799439011';
  const now = new Date('2026-06-01T00:00:00Z');
  const { errors, payload } = mapping.buildJobPayload(record, roleId, now);

  assert.deepEqual(errors, []);
  assert.equal(payload.title, 'Frontend Developer');
  assert.equal(payload.company, 'Acme Corp');
  assert.equal(payload.role, roleId);
  assert.equal(payload.salaryRange, '1000-2000 USD monthly');
  assert.equal(payload.salary, '1000-2000 USD monthly');
  assert.equal(payload.currency, 'USD');
  assert.deepEqual(payload.requirements, []);
  assert.deepEqual(payload.preferredSkills, ['JavaScript', 'React']);
  assert.equal(payload.location, 'Anywhere');
  assert.equal(payload.link, 'https://jobicy.com/jobs/1001-frontend-developer');
  assert.equal(payload.applicationUrl, 'https://jobicy.com/jobs/1001-frontend-developer');
  assert.equal(payload.source, 'jobicy');
  assert.equal(payload.externalId, '1001');
  assert.equal(payload.isActive, true);
  assert.equal(payload.lastVerifiedAt, now);
  assert.equal(payload.expiresAt.toISOString(), '2099-02-01T00:00:00.000Z');
  assert.equal(payload.description, 'Build accessible web applications.');
});

test('buildJobPayload rejects missing essentials, expired listings and unsafe URLs', () => {
  const roleId = '507f1f77bcf86cd799439011';
  const now = new Date('2026-06-01T00:00:00Z');

  const noCompany = mapping.buildJobPayload(makeRecord({
    metadata: { providerId: 'jobicy', companyName: null }
  }), roleId, now);
  assert.ok(noCompany.errors.some(error => /Company is required/.test(error)));

  const expired = mapping.buildJobPayload(makeRecord({
    metadata: { providerId: 'jobicy', companyName: 'Acme', expiryDate: '2020-01-01T00:00:00Z' }
  }), roleId, now);
  assert.ok(expired.errors.some(error => /Expired listings cannot be published/.test(error)));

  const badUrl = mapping.buildJobPayload(makeRecord({
    externalUrl: 'https://user:pass@jobicy.com/jobs/1001',
    metadata: { providerId: 'jobicy', companyName: 'Acme' }
  }), roleId, now);
  assert.ok(badUrl.errors.some(error => /source listing URL/.test(error)));

  const badApplication = mapping.buildJobPayload(makeRecord({
    metadata: {
      providerId: 'jobicy',
      companyName: 'Acme',
      applicationUrl: 'javascript:alert(1)'
    }
  }), roleId, now);
  assert.ok(badApplication.errors.some(error => /Application URL/.test(error)));
});
