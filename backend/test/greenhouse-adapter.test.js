const test = require('node:test');
const assert = require('node:assert/strict');

const adapter = require('../adapters/greenhouse');

const ORIGINAL_FETCH = globalThis.fetch;

function jsonResponse(body, status = 200, headers = {}) {
  const normalizedHeaders = {};
  for (const [key, value] of Object.entries(headers)) normalizedHeaders[key.toLowerCase()] = String(value);
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: name => normalizedHeaders[String(name).toLowerCase()] ?? null
    },
    json: async () => body,
    text: async () => text
  };
}

function installFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const record = { url: String(url), options: options || {} };
    calls.push(record);
    return handler(record.url, record.options, calls.length);
  };
  return calls;
}

function makeJob(id, overrides = {}) {
  return {
    id,
    internal_job_id: id + 1000,
    title: `Greenhouse Role ${id}`,
    updated_at: '2026-01-03T04:05:06Z',
    requisition_id: `REQ-${id}`,
    location: { name: 'Remote' },
    absolute_url: `https://boards.greenhouse.io/acme/jobs/${id}`,
    language: 'en',
    metadata: null,
    content: '<p>Build <strong>accessible</strong> products.</p><script>alert(1)</script>',
    departments: [{ id: 1, name: 'Engineering', parent_id: null, child_ids: [] }],
    offices: [{ id: 2, name: 'New York', location: 'New York, NY, United States' }],
    ...overrides
  };
}

function jobsPage(jobs) {
  return { jobs, meta: { total: jobs.length } };
}

test.beforeEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

// ---------------------------------------------------------------------------
// A. Adapter basics
// ---------------------------------------------------------------------------

test('A: valid board listing is normalized into a pending-ready job payload', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([makeJob(127817, {
    company_name: 'Acme Corp'
  })])));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.equal(calls.length, 1);
  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://boards-api.greenhouse.io');
  assert.equal(requested.pathname, '/v1/boards/acme/jobs');
  assert.equal(requested.searchParams.get('content'), 'true');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers.Accept, 'application/json');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);

  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.contentType, 'job');
  assert.equal(record.externalId, '127817');
  assert.equal(record.title, 'Greenhouse Role 127817');
  assert.equal(record.externalUrl, 'https://boards.greenhouse.io/acme/jobs/127817');
  assert.equal(record.canonicalUrl, record.externalUrl);
  assert.equal(record.provider, 'Greenhouse');
  assert.equal(record.description, 'Build accessible products.');
  assert.equal(record.publishedDate, null);
  assert.ok(record.lastCheckedDate instanceof Date);
  assert.deepEqual(record.skills, []);

  assert.equal(record.metadata.provider, 'greenhouse');
  assert.equal(record.metadata.providerId, 'greenhouse');
  assert.equal(record.metadata.boardToken, 'acme');
  assert.equal(record.metadata.companyName, 'Acme Corp');
  assert.equal(record.metadata.location, 'Remote');
  assert.equal(record.metadata.geo, 'Remote');
  assert.deepEqual(record.metadata.departments, ['Engineering']);
  assert.deepEqual(record.metadata.offices, ['New York']);
  assert.deepEqual(record.metadata.officeLocations, ['New York, NY, United States']);
  assert.equal(record.metadata.requisitionId, 'REQ-127817');
  assert.equal(record.metadata.internalJobId, '128817');
  assert.equal(record.metadata.language, 'en');
  assert.equal(record.metadata.updatedAt, '2026-01-03T04:05:06.000Z');
  assert.equal(record.metadata.firstPublished, null);
  assert.equal(record.metadata.applicationDeadline, null);
  assert.equal(record.metadata.providerMetadata, null);
  assert.ok(record.metadata.fetchedAt);
  assert.equal(Number.isNaN(Date.parse(record.metadata.fetchedAt)), false);
});

test('A: fields not supplied by Greenhouse are never invented', async () => {
  installFetch(() => jsonResponse(jobsPage([makeJob(2002, {
    company_name: undefined,
    content: undefined,
    departments: undefined,
    offices: undefined,
    location: undefined,
    metadata: undefined,
    first_published: undefined
  })])));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.description, null);
  assert.equal(record.publishedDate, null);
  assert.deepEqual(record.skills, []);
  assert.equal(record.metadata.companyName, null);
  assert.equal(record.metadata.location, null);
  assert.equal(record.metadata.geo, null);
  assert.deepEqual(record.metadata.departments, []);
  assert.deepEqual(record.metadata.offices, []);
  assert.deepEqual(record.metadata.officeLocations, []);
  assert.equal('salaryRaw' in record.metadata, false);
  assert.equal('salaryMin' in record.metadata, false);
  assert.equal('salaryMax' in record.metadata, false);
  assert.equal('salaryCurrency' in record.metadata, false);
  assert.equal('expiryDate' in record.metadata, false);
  assert.equal('applicationUrl' in record.metadata, false);
  assert.equal('employmentType' in record.metadata, false);
});

test('A: company identity is not derived from the board token and skills are not inferred', async () => {
  installFetch(() => jsonResponse(jobsPage([makeJob(2003, {
    company_name: undefined,
    skills: ['Invented Skill']
  })])));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.equal(records.length, 1);
  assert.equal(records[0].metadata.companyName, null);
  assert.equal(records[0].metadata.boardToken, 'acme');
  assert.deepEqual(records[0].skills, []);
});

test('A: first_published is parsed when supplied and updated_at alone is not a publication date', () => {
  const withFirstPublished = adapter.normalizeJob(makeJob(1, {
    first_published: '2025-11-02T10:00:00Z',
    updated_at: '2026-01-03T04:05:06Z'
  }), { boardToken: 'acme' });
  assert.ok(withFirstPublished.publishedDate instanceof Date);
  assert.equal(withFirstPublished.publishedDate.toISOString(), '2025-11-02T10:00:00.000Z');
  assert.equal(withFirstPublished.metadata.firstPublished, '2025-11-02T10:00:00.000Z');
  assert.equal(withFirstPublished.metadata.updatedAt, '2026-01-03T04:05:06.000Z');

  const withoutFirstPublished = adapter.normalizeJob(makeJob(2), { boardToken: 'acme' });
  assert.equal(withoutFirstPublished.publishedDate, null);
  assert.equal(withoutFirstPublished.metadata.firstPublished, null);
  assert.equal(withoutFirstPublished.metadata.updatedAt, '2026-01-03T04:05:06.000Z');
});

test('A: empty board returns an empty array', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([])));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.deepEqual(records, []);
  assert.equal(calls.length, 1);
});

test('A: missing or blank board token is rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const config of [{}, { provider: 'greenhouse' }, { boardToken: '' }, { boardToken: '   ' }, { boardToken: null }]) {
    await assert.rejects(
      () => adapter.fetchJobs(config),
      err => err.code === 'INVALID_CONFIG' && /not configured/i.test(err.message)
    );
  }
  assert.equal(calls.length, 0);
});

test('A: invalid board tokens are rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  const invalidTokens = [
    '../other',
    'acme/jobs',
    'acme.evil',
    'acme?content=false',
    'acme#frag',
    'acme%2Fother',
    'https://evil.example.test',
    'acme corp',
    '-acme',
    '_acme',
    'a'.repeat(101),
    { bad: true }
  ];

  for (const token of invalidTokens) {
    assert.throws(
      () => adapter.buildUrl({ provider: 'greenhouse', boardToken: token }),
      err => err.code === 'INVALID_CONFIG'
    );
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: token }),
      err => err.code === 'INVALID_CONFIG'
    );
  }
  assert.equal(calls.length, 0);
});

test('A: unsupported provider is rejected and valid token characters are accepted', () => {
  const calls = [];

  assert.throws(
    () => adapter.buildUrl({ provider: 'lever', boardToken: 'acme' }),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => adapter.buildUrl(null),
    err => err.code === 'INVALID_CONFIG'
  );

  const url = adapter.buildUrl({ provider: 'greenhouse', boardToken: 'acme_corp-2' });
  assert.equal(url, 'https://boards-api.greenhouse.io/v1/boards/acme_corp-2/jobs?content=true');
  assert.equal(calls.length, 0);
});

test('A: malformed response bodies and invalid JSON are rejected', async () => {
  const cases = [
    null,
    [],
    'not-an-object',
    { success: true },
    { jobs: 'not-an-array' },
    { meta: { total: 0 } }
  ];

  for (const body of cases) {
    installFetch(() => jsonResponse(body));
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
      err => err.code === 'MALFORMED_RESPONSE'
    );
  }

  installFetch(() => jsonResponse('{"jobs": ['));
  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'MALFORMED_RESPONSE'
  );

  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
    text: async () => {
      throw new Error('body stream failed');
    }
  }));
  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'MALFORMED_RESPONSE'
  );
});

test('A: jobs with missing ID, missing title or invalid listing URL are skipped', async () => {
  const jobs = [
    makeJob(undefined),
    makeJob(0),
    makeJob('abc'),
    makeJob(3002, { title: '' }),
    makeJob(3003, { title: '   ' }),
    makeJob(3004, { title: '<script>alert(1)</script>' }),
    makeJob(3005, { absolute_url: 'javascript:alert(1)' }),
    makeJob(3006, { absolute_url: '' }),
    makeJob(3007, { absolute_url: 'not a url' }),
    makeJob(3008, { absolute_url: 'https://user:pass@boards.greenhouse.io/acme/jobs/3008' }),
    makeJob(3009, { absolute_url: 'http://localhost:3000/jobs/3009' }),
    makeJob(3010, { absolute_url: `https://boards.greenhouse.io/${'a'.repeat(2100)}` }),
    makeJob(3011, { title: 'Valid Role' })
  ];
  installFetch(() => jsonResponse(jobsPage(jobs)));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.equal(records.length, 1);
  assert.equal(records[0].externalId, '3011');
});

test('A: employer-hosted absolute_url values are accepted for storage and never fetched', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob(4001, { absolute_url: 'http://your.co/careers?gh_jid=4001' }),
    makeJob(4002, { absolute_url: 'https://careers.acme.example.test/jobs/4002' })
  ])));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.equal(calls.length, 1);
  assert.equal(records.length, 2);
  assert.equal(records[0].externalUrl, 'http://your.co/careers?gh_jid=4001');
  assert.equal(records[1].externalUrl, 'https://careers.acme.example.test/jobs/4002');
  assert.equal(new URL(calls[0].url).hostname, 'boards-api.greenhouse.io');
});

// ---------------------------------------------------------------------------
// B. Normalization
// ---------------------------------------------------------------------------

test('B: departments, offices and locations are normalized and deduplicated', () => {
  const record = adapter.normalizeJob(makeJob(5001, {
    location: { name: '  New   York, NY  ' },
    departments: [
      { id: 1, name: 'Engineering' },
      { id: 2, name: 'engineering' },
      { id: 3, name: 'Product' },
      { id: 4, name: '<b>Design</b>' },
      { id: 5, name: '' },
      { id: 6 }
    ],
    offices: [
      { id: 10, name: 'New York', location: 'New York, NY' },
      { id: 11, name: 'new york', location: 'new york, ny' },
      { id: 12, name: 'London', location: 'London, UK' },
      'Remote'
    ]
  }), { boardToken: 'acme' });

  assert.equal(record.metadata.location, 'New York, NY');
  assert.deepEqual(record.metadata.departments, ['Engineering', 'Product', 'Design']);
  assert.deepEqual(record.metadata.offices, ['New York', 'London', 'Remote']);
  assert.deepEqual(record.metadata.officeLocations, ['New York, NY', 'London, UK']);
});

test('B: provider custom metadata is preserved in bounded plain text', () => {
  const record = adapter.normalizeJob(makeJob(5002, {
    metadata: [
      { id: 1, name: 'Employment Type', value_type: 'text', value: 'Full-time' },
      { id: 2, name: '<b>Team</b>', value: { nested: true } },
      { id: 3, name: 'XSS', value: '<script>alert(1)</script>Safe' },
      { id: 4, name: 'Empty', value: null },
      { id: 5, name: 'Huge', value: 'Z'.repeat(1000) }
    ]
  }), { boardToken: 'acme' });

  assert.deepEqual(record.metadata.providerMetadata, [
    { name: 'Employment Type', value: 'Full-time' },
    { name: 'Team', value: '{"nested":true}' },
    { name: 'XSS', value: 'Safe' },
    { name: 'Huge', value: 'Z'.repeat(300) }
  ]);

  const objectMetadata = adapter.normalizeJob(makeJob(5003, {
    metadata: { Location: 'Remote', Score: 42, Ignored: { bad: true }, Empty: '' }
  }), { boardToken: 'acme' });
  assert.deepEqual(objectMetadata.metadata.providerMetadata, [
    { name: 'Location', value: 'Remote' },
    { name: 'Score', value: '42' },
    { name: 'Ignored', value: '{"bad":true}' }
  ]);
});

test('B: provider metadata is bounded to a fixed number of entries', () => {
  const many = Array.from({ length: 50 }, (_, index) => ({
    name: `Field ${index}`,
    value: `Value ${index}`
  }));
  const record = adapter.normalizeJob(makeJob(5004, { metadata: many }), { boardToken: 'acme' });

  assert.equal(record.metadata.providerMetadata.length, 20);
  assert.equal(record.metadata.providerMetadata[0].name, 'Field 0');
  assert.equal(record.metadata.providerMetadata[19].name, 'Field 19');
});

test('B: malformed metadata shapes are ignored safely', () => {
  for (const metadata of [42, 'text', true, []]) {
    const record = adapter.normalizeJob(makeJob(5005, { metadata }), { boardToken: 'acme' });
    assert.equal(record.metadata.providerMetadata, null);
  }

  const record = adapter.normalizeJob(makeJob(5006, {
    departments: { bad: true },
    offices: 'not-an-array',
    location: { name: { bad: true } },
    requisition_id: { bad: true },
    language: { bad: true }
  }), { boardToken: 'acme' });

  assert.deepEqual(record.metadata.departments, []);
  assert.deepEqual(record.metadata.offices, []);
  assert.deepEqual(record.metadata.officeLocations, []);
  assert.equal(record.metadata.location, null);
  assert.equal(record.metadata.requisitionId, null);
  assert.equal(record.metadata.language, null);
});

test('B: invalid dates and identifiers become null instead of guessed data', () => {
  const record = adapter.normalizeJob(makeJob(5007, {
    first_published: 'not-a-date',
    updated_at: 'not-a-date',
    application_deadline: 'not-a-date',
    internal_job_id: 0
  }), { boardToken: 'acme' });

  assert.equal(record.publishedDate, null);
  assert.equal(record.metadata.firstPublished, null);
  assert.equal(record.metadata.updatedAt, null);
  assert.equal(record.metadata.applicationDeadline, null);
  assert.equal(record.metadata.internalJobId, null);
});

test('B: normalizeJobs skips invalid records and de-duplicates provider IDs', () => {
  const records = adapter.normalizeJobs([
    makeJob(6001, { title: 'First Title' }),
    makeJob(6001, { title: 'Duplicate Title' }),
    makeJob(6002, { title: '' }),
    makeJob(6003, { title: 'Second Title' })
  ], { boardToken: 'acme' });

  assert.deepEqual(records.map(record => record.externalId), ['6001', '6003']);
  assert.equal(records[0].title, 'First Title');
  assert.deepEqual(adapter.normalizeJobs(null), []);
});

// ---------------------------------------------------------------------------
// C. Limits and bounded processing
// ---------------------------------------------------------------------------

test('C: context limitPerSync bounds processed records and overrides config limits', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob(1),
    makeJob(2),
    makeJob(3),
    makeJob(4),
    makeJob(5)
  ])));

  const records = await adapter.fetchJobs(
    { provider: 'greenhouse', boardToken: 'acme', limit: 4, limitPerSync: 3 },
    { limitPerSync: 2 }
  );

  assert.equal(calls.length, 1);
  assert.deepEqual(records.map(record => record.externalId), ['1', '2']);
});

test('C: config limitPerSync and limit are used when context override is absent', async () => {
  installFetch(() => jsonResponse(jobsPage([makeJob(1), makeJob(2), makeJob(3), makeJob(4)])));
  const fromConfigLimit = await adapter.fetchJobs({
    provider: 'greenhouse',
    boardToken: 'acme',
    limitPerSync: 3
  });
  assert.deepEqual(fromConfigLimit.map(record => record.externalId), ['1', '2', '3']);

  installFetch(() => jsonResponse(jobsPage([makeJob(1), makeJob(2), makeJob(3), makeJob(4)])));
  const fromConfigLimitOnly = await adapter.fetchJobs({
    provider: 'greenhouse',
    boardToken: 'acme',
    limit: 1
  });
  assert.deepEqual(fromConfigLimitOnly.map(record => record.externalId), ['1']);
});

test('C: limit is capped at MAX_LIMIT to prevent unbounded processing', async () => {
  const jobs = Array.from({ length: adapter.MAX_LIMIT + 25 }, (_, index) => makeJob(index + 1));
  installFetch(() => jsonResponse(jobsPage(jobs)));

  const records = await adapter.fetchJobs(
    { provider: 'greenhouse', boardToken: 'acme' },
    { limitPerSync: 1000 }
  );

  assert.equal(records.length, adapter.MAX_LIMIT);
  assert.equal(records[0].externalId, '1');
  assert.equal(records[records.length - 1].externalId, String(adapter.MAX_LIMIT));
});

test('C: invalid limits are rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const badLimit of [0, -1, 1.5, 'abc', {}]) {
    await assert.rejects(
      () => adapter.fetchJobs(
        { provider: 'greenhouse', boardToken: 'acme' },
        { limitPerSync: badLimit }
      ),
      err => err.code === 'INVALID_CONFIG'
    );
  }

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme', limit: 0 }),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.equal(calls.length, 0);
});

test('C: duplicate provider IDs in one page produce one record and keep the first', async () => {
  installFetch(() => jsonResponse(jobsPage([
    makeJob(7001, { title: 'First Occurrence' }),
    makeJob(7001, { title: 'Second Occurrence' }),
    makeJob(7002, { title: 'Other Role' })
  ])));

  const records = await adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' });

  assert.deepEqual(records.map(record => record.externalId), ['7001', '7002']);
  assert.equal(records[0].title, 'First Occurrence');
});

test('C: oversized response is rejected by Content-Length before reading the body', async () => {
  let textCalled = false;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: {
      get: name => (String(name).toLowerCase() === 'content-length' ? String(adapter.MAX_RESPONSE_BYTES + 1) : null)
    },
    text: async () => {
      textCalled = true;
      return '{"jobs":[]}';
    }
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(textCalled, false);
});

test('C: oversized response body without Content-Length is rejected', async () => {
  const huge = `{"jobs":[],"padding":"${'x'.repeat(adapter.MAX_RESPONSE_BYTES + 10)}"}`;
  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => huge
  }));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
});

test('C: oversized streaming response is cancelled and rejected', async () => {
  let cancelled = false;
  let reads = 0;
  const chunk = new Uint8Array(1024 * 1024);
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: {
      getReader: () => ({
        read: async () => {
          reads += 1;
          return { done: false, value: chunk };
        },
        cancel: async () => {
          cancelled = true;
        }
      })
    }
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(cancelled, true);
  assert.equal(reads > 1, true);
});

test('C: oversized provider strings are truncated to DiscoveryRecord limits', () => {
  const record = adapter.normalizeJob(makeJob(8001, {
    title: 'T'.repeat(500),
    content: `<p>${'A'.repeat(10000)}<script>${'B'.repeat(1000)}</script></p>`,
    company_name: 'C'.repeat(500),
    location: { name: 'L'.repeat(500) },
    departments: Array.from({ length: 40 }, (_, index) => ({ name: `Department ${index}` })),
    offices: Array.from({ length: 40 }, (_, index) => ({
      name: `Office ${index}`,
      location: `Location ${index}`
    }))
  }), { boardToken: 'acme' });

  assert.equal(record.title.length, 200);
  assert.equal(record.description.length, 2000);
  assert.equal(record.metadata.companyName.length, 200);
  assert.equal(record.metadata.location.length, 300);
  assert.equal(record.metadata.departments.length, 20);
  assert.equal(record.metadata.offices.length, 20);
  assert.equal(record.metadata.officeLocations.length, 20);
  assert.equal(record.metadata.offices[0].length <= 150, true);
  assert.equal(record.metadata.officeLocations[0].length <= 300, true);
});

// ---------------------------------------------------------------------------
// D. Provider failures
// ---------------------------------------------------------------------------

test('D: HTTP 429 is reported with Retry-After and is not retried', async () => {
  const calls = installFetch(() => jsonResponse(
    { error: 'slow down' },
    429,
    { 'Retry-After': '120' }
  ));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'RATE_LIMITED' &&
      err.status === 429 &&
      err.retryAfterSeconds === 120 &&
      /Retry after 120 seconds/.test(err.message)
  );
  assert.equal(calls.length, 1);
});

test('D: Retry-After HTTP-date is parsed and bounded', () => {
  const now = Date.parse('2026-01-01T00:00:00Z');
  assert.equal(adapter.parseRetryAfter('Thu, 01 Jan 2026 00:02:00 GMT', now), 120);
  assert.equal(adapter.parseRetryAfter('30'), 30);
  assert.equal(adapter.parseRetryAfter('invalid'), null);
  assert.equal(adapter.parseRetryAfter('Thu, 01 Jan 2026 00:00:00 GMT', now), 0);
});

test('D: HTTP 404 is surfaced as a clear HTTP error without retries', async () => {
  const calls = installFetch(() => jsonResponse({ error: 'Not found' }, 404));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'missing-board' }),
    err => err.code === 'HTTP_ERROR' && err.status === 404 && /not found/i.test(err.message)
  );
  assert.equal(calls.length, 1);
});

test('D: HTTP 5xx is surfaced as an HTTP error without retries', async () => {
  for (const status of [500, 502, 503]) {
    const calls = installFetch(() => jsonResponse('<html>server error</html>', status));

    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
      err => err.code === 'HTTP_ERROR' && err.status === status
    );
    assert.equal(calls.length, 1);
  }
});

test('D: request timeout aborts and reports TIMEOUT', async () => {
  installFetch((url, options) => new Promise((resolve, reject) => {
    const signal = options.signal;
    const abort = () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      reject(err);
    };
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  }));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme', timeoutMs: 100 }),
    err => err.code === 'TIMEOUT'
  );
});

test('D: network failure is wrapped with NETWORK_ERROR', async () => {
  installFetch(() => {
    throw new Error('socket hang up');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'NETWORK_ERROR' && /socket hang up/.test(err.message)
  );
});

test('D: redirect responses are rejected because redirect is set to error', async () => {
  const calls = installFetch((url, options) => {
    assert.equal(options.redirect, 'error');
    throw new TypeError('unexpected redirect');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'NETWORK_ERROR' && /redirect/i.test(err.message)
  );
  assert.equal(calls.length, 1);
});

test('D: HTTP error body snippets are bounded and sanitized', async () => {
  installFetch(() => jsonResponse(
    `<script>alert(1)</script>${'X'.repeat(1000)}`,
    400
  ));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'greenhouse', boardToken: 'acme' }),
    err => err.code === 'HTTP_ERROR' &&
      err.status === 400 &&
      /alert/.test(err.message) === false &&
      err.message.length < 300
  );
});

// ---------------------------------------------------------------------------
// E. Security
// ---------------------------------------------------------------------------

test('E: HTML sanitization removes scripts, styles, unsafe elements and attributes', () => {
  const html = [
    '<!-- hidden comment -->',
    '<style>body{display:none}</style>',
    '<script>alert("xss")</script>',
    '<iframe src="https://evil.example.test">frame content</iframe>',
    '<svg onload="alert(1)"><circle /></svg>',
    '<p>Build <strong>great</strong> products.</p>',
    '<ul><li>JavaScript</li><li>React</li></ul>',
    '<img src="x" onerror="alert(1)">',
    '<a href="javascript:alert(1)" onclick="alert(2)">Apply</a>'
  ].join('');

  const text = adapter.sanitizeHtml(html);

  assert.match(text, /Build great products\./);
  assert.match(text, /JavaScript/);
  assert.match(text, /React/);
  assert.match(text, /Apply/);
  assert.doesNotMatch(text, /alert|display:none|iframe|onerror|onclick|onload|hidden comment|javascript:/i);
  assert.doesNotMatch(text, /<[^>]+>/);
});

test('E: encoded script tags and HTML entities in descriptions cannot survive as markup', () => {
  const encoded = adapter.sanitizeHtml('&lt;script&gt;alert(1)&lt;/script&gt;Safe text');
  assert.equal(encoded, 'Safe text');
  assert.doesNotMatch(encoded, /script|alert/i);
});

test('E: provider XSS descriptions are stored as plain text only', () => {
  const xssPayloads = [
    '<script>alert(1)</script><p>Legit description</p>',
    '<img src=x onerror=alert(1)>Legit description',
    '<iframe src="javascript:alert(1)"></iframe>Legit description',
    '&lt;script&gt;alert(1)&lt;/script&gt;Legit description',
    '<svg onload="alert(1)"></svg>Legit description'
  ];

  for (const [index, payload] of xssPayloads.entries()) {
    const record = adapter.normalizeJob(makeJob(9000 + index, { content: payload }), { boardToken: 'acme' });
    assert.ok(record);
    assert.match(record.description, /Legit description/);
    assert.doesNotMatch(record.description, /<script|alert|onerror|onload|iframe|javascript:/i);
    assert.doesNotMatch(record.description, /<[^>]+>/);
  }
});

test('E: listing URL validation rejects unsafe schemes, credentials and internal hosts', () => {
  const unsafe = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://boards.greenhouse.io/acme/jobs/1',
    'https://user:pass@boards.greenhouse.io/acme/jobs/1',
    'http://localhost/jobs/1',
    'http://localhost:3000/jobs/1',
    'http://127.0.0.1/jobs/1',
    'http://10.0.0.1/jobs/1',
    'http://169.254.169.254/latest/meta-data',
    'http://192.168.1.1/jobs/1',
    'http://[::1]/jobs/1',
    'http://service.local/jobs/1',
    'not a url',
    '',
    `https://boards.greenhouse.io/${'a'.repeat(2100)}`
  ];

  for (const value of unsafe) {
    assert.equal(adapter.validateListingUrl(value), null, `expected rejection for ${value}`);
  }

  assert.equal(
    adapter.validateListingUrl('https://boards.greenhouse.io/acme/jobs/123'),
    'https://boards.greenhouse.io/acme/jobs/123'
  );
  assert.equal(
    adapter.validateListingUrl('http://your.co/careers?gh_jid=444444'),
    'http://your.co/careers?gh_jid=444444'
  );
});

test('E: buildUrl only ever targets the official Greenhouse host and path', () => {
  const url = adapter.buildUrl({
    provider: 'greenhouse',
    boardToken: 'acme',
    url: 'https://evil.example.test/api',
    apiUrl: 'http://127.0.0.1:8080',
    endpoint: 'https://evil.example.test/jobs'
  });

  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://boards-api.greenhouse.io');
  assert.equal(parsed.pathname, '/v1/boards/acme/jobs');
  assert.equal(parsed.searchParams.get('content'), 'true');
  assert.equal(parsed.searchParams.get('url'), null);
  assert.equal(parsed.searchParams.get('apiUrl'), null);
});

test('E: non-official API URLs are rejected by validateRequestUrl and apiFetch', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([])));

  const rejectedUrls = [
    'https://evil.example.test/v1/boards/acme/jobs',
    'http://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true',
    'https://boards-api.greenhouse.io.evil.example.test/v1/boards/acme/jobs?content=true',
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs/123',
    'https://boards-api.greenhouse.io/v1/boards/../jobs',
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=false',
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true&extra=1',
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true&content=true',
    'https://user:pass@boards-api.greenhouse.io/v1/boards/acme/jobs?content=true',
    'https://boards-api.greenhouse.io:444/v1/boards/acme/jobs?content=true',
    'not a url'
  ];

  for (const url of rejectedUrls) {
    assert.throws(() => adapter.validateRequestUrl(url), err => err.code === 'INVALID_URL', url);
    await assert.rejects(() => adapter.apiFetch(url), err => err.code === 'INVALID_URL', url);
  }
  assert.equal(calls.length, 0);
});

test('E: adapter never logs or sends credentials and passes only safe request options', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([makeJob(1)])));

  await adapter.fetchJobs({
    provider: 'greenhouse',
    boardToken: 'acme',
    apiKey: 'should-not-be-used',
    token: 'should-not-be-used'
  });

  assert.equal(calls.length, 1);
  const parsed = new URL(calls[0].url);
  assert.equal(parsed.searchParams.has('apiKey'), false);
  assert.equal(parsed.searchParams.has('token'), false);
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);
  assert.equal(calls[0].options.headers['X-Api-Key'], undefined);
  assert.equal(calls[0].options.body, undefined);
});
