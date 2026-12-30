const test = require('node:test');
const assert = require('node:assert/strict');

const adapter = require('../adapters/jobicy');

const ORIGINAL_FETCH = globalThis.fetch;

function jsonResponse(body, status = 200, headers = {}) {
  const normalizedHeaders = {};
  for (const [key, value] of Object.entries(headers)) normalizedHeaders[key.toLowerCase()] = String(value);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: name => normalizedHeaders[String(name).toLowerCase()] ?? null
    },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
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

function makeJob(overrides = {}) {
  return {
    id: 1001,
    url: 'https://jobicy.com/jobs/1001-frontend-developer',
    jobSlug: '1001-frontend-developer',
    jobTitle: 'Frontend Developer',
    companyName: 'Acme Corp',
    companyLogo: 'https://cdn.example.test/logo.png',
    jobIndustry: ['Engineering', 'Technology'],
    jobType: ['Full-Time'],
    jobTypeSlugs: ['full-time'],
    jobGeo: 'Anywhere',
    jobLevel: 'Senior',
    jobLevelSlugs: ['senior'],
    jobExcerpt: 'Build accessible web applications.',
    jobDescription: '<p>Build <strong>accessible</strong> web applications.</p>',
    pubDate: '2026-01-02T03:04:05Z',
    companySlug: 'acme-corp',
    expiryDate: '2026-02-01T00:00:00Z',
    salaryMin: 1000,
    salaryMax: 2000,
    salaryCurrency: 'USD',
    salaryPeriod: 'monthly',
    ...overrides
  };
}

function jobsPage(jobs, nextCursor = null, hasMore = false) {
  return {
    apiVersion: '2.4.1',
    documentationUrl: 'https://jobicy.com/jobs-rss-feed',
    jobCount: jobs.length,
    lastUpdate: jobs.length ? jobs[0].pubDate || '' : '',
    nextCursor,
    hasMore,
    appliedFilters: { count: jobs.length || 100 },
    jobs,
    statusCode: 200,
    success: true
  };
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

test('A: valid job response is normalized into a pending-ready job payload', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([makeJob()])));

  const records = await adapter.fetchJobs({ provider: 'jobicy' });

  assert.equal(calls.length, 1);
  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.contentType, 'job');
  assert.equal(record.externalId, '1001');
  assert.equal(record.title, 'Frontend Developer');
  assert.equal(record.externalUrl, 'https://jobicy.com/jobs/1001-frontend-developer');
  assert.equal(record.canonicalUrl, record.externalUrl);
  assert.equal(record.provider, 'Jobicy');
  assert.equal(record.description, 'Build accessible web applications.');
  assert.ok(record.publishedDate instanceof Date);
  assert.equal(record.publishedDate.toISOString(), '2026-01-02T03:04:05.000Z');
  assert.ok(record.lastCheckedDate instanceof Date);
  assert.equal(record.metadata.providerId, 'jobicy');
  assert.equal(record.metadata.companyName, 'Acme Corp');
  assert.equal(record.metadata.companyLogo, 'https://cdn.example.test/logo.png');
  assert.equal(record.metadata.location, 'Anywhere');
  assert.deepEqual(record.metadata.employmentType, ['full-time']);
  assert.deepEqual(record.metadata.employmentTypeRaw, ['Full-Time']);
  assert.equal(record.metadata.level, 'Senior');
  assert.deepEqual(record.metadata.industry, ['Engineering', 'Technology']);
  assert.equal(record.metadata.salaryMin, 1000);
  assert.equal(record.metadata.salaryMax, 2000);
  assert.equal(record.metadata.salaryCurrency, 'USD');
  assert.equal(record.metadata.salaryInterval, 'monthly');
  assert.equal(record.metadata.salaryRaw, '1000-2000 USD monthly');
  assert.equal(record.metadata.expiryDate, '2026-02-01T00:00:00.000Z');
  assert.equal(record.metadata.applicationUrl, null);
  assert.equal(record.metadata.providerStatus, null);
  assert.ok(record.metadata.fetchedAt);
});

test('A: empty jobs response returns an empty array', async () => {
  installFetch(() => jsonResponse(jobsPage([])));

  const records = await adapter.fetchJobs({ provider: 'jobicy' });

  assert.deepEqual(records, []);
});

test('A: missing optional fields are handled without inventing values', async () => {
  const minimal = {
    id: 2002,
    url: 'https://jobicy.com/jobs/2002-role',
    jobTitle: 'Support Engineer'
  };
  installFetch(() => jsonResponse(jobsPage([minimal])));

  const records = await adapter.fetchJobs({});

  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.description, null);
  assert.equal(record.publishedDate, null);
  assert.deepEqual(record.skills, []);
  assert.equal(record.metadata.companyName, null);
  assert.equal(record.metadata.companyLogo, null);
  assert.equal(record.metadata.location, null);
  assert.deepEqual(record.metadata.employmentType, []);
  assert.deepEqual(record.metadata.employmentTypeRaw, []);
  assert.deepEqual(record.metadata.industry, []);
  assert.equal(record.metadata.salaryMin, null);
  assert.equal(record.metadata.salaryMax, null);
  assert.equal(record.metadata.salaryRaw, null);
  assert.equal(record.metadata.expiryDate, null);
  assert.equal(record.metadata.applicationUrl, null);
});

test('A: malformed response bodies are rejected', async () => {
  const cases = [
    null,
    [],
    { success: true, jobs: 'not-an-array' },
    { success: true }
  ];

  for (const body of cases) {
    installFetch(() => jsonResponse(body));
    await assert.rejects(
      () => adapter.fetchJobs({}),
      err => err.code === 'MALFORMED_RESPONSE'
    );
  }

  installFetch(() => jsonResponse({ success: false, message: 'bad request' }));
  await assert.rejects(() => adapter.fetchJobs({}), err => err.code === 'API_ERROR');
});

test('A: jobs with missing ID, missing title, or invalid listing URL are skipped', async () => {
  const jobs = [
    makeJob({ id: undefined }),
    makeJob({ id: 0 }),
    makeJob({ id: 3003, jobTitle: '' }),
    makeJob({ id: 3004, url: 'javascript:alert(1)' }),
    makeJob({ id: 3005, url: 'https://evil.example.test/job/3005' }),
    makeJob({ id: 3006, url: 'not a url' }),
    makeJob({ id: 3007, jobTitle: 'Valid Role' })
  ];
  installFetch(() => jsonResponse(jobsPage(jobs)));

  const records = await adapter.fetchJobs({});

  assert.equal(records.length, 1);
  assert.equal(records[0].externalId, '3007');
});

// ---------------------------------------------------------------------------
// B. Normalization
// ---------------------------------------------------------------------------

test('B: normalization maps company, location, job type, level and industry', () => {
  const record = adapter.normalizeJob(makeJob({
    companyName: 'Example Labs',
    jobGeo: 'USA, Canada',
    jobType: ['Full-Time', 'Contract'],
    jobTypeSlugs: ['full-time', 'contract'],
    jobLevel: 'Senior, Midweight',
    jobLevelSlugs: ['senior', 'midweight'],
    jobIndustry: ['Engineering', 'Product']
  }));

  assert.equal(record.metadata.companyName, 'Example Labs');
  assert.equal(record.metadata.companySlug, 'acme-corp');
  assert.equal(record.metadata.location, 'USA, Canada');
  assert.equal(record.metadata.geo, 'USA, Canada');
  assert.deepEqual(record.metadata.employmentType, ['full-time', 'contract']);
  assert.deepEqual(record.metadata.employmentTypeRaw, ['Full-Time', 'Contract']);
  assert.deepEqual(record.metadata.employmentTypeSlugs, ['full-time', 'contract']);
  assert.equal(record.metadata.level, 'Senior, Midweight');
  assert.deepEqual(record.metadata.levelSlugs, ['senior', 'midweight']);
  assert.deepEqual(record.metadata.industry, ['Engineering', 'Product']);
});

test('B: employment type falls back to normalized display values when slugs are absent', () => {
  const record = adapter.normalizeJob(makeJob({
    jobType: ['Full-Time', 'Part Time'],
    jobTypeSlugs: []
  }));

  assert.deepEqual(record.metadata.employmentType, ['full-time', 'part-time']);
  assert.deepEqual(record.metadata.employmentTypeRaw, ['Full-Time', 'Part Time']);
});

test('B: salary and expiry are normalized safely', () => {
  const record = adapter.normalizeJob(makeJob({
    salaryMin: 50000,
    salaryMax: 75000,
    salaryCurrency: 'eur',
    salaryPeriod: 'Yearly',
    expiryDate: '2026-03-04T05:06:07Z'
  }));

  assert.equal(record.metadata.salaryMin, 50000);
  assert.equal(record.metadata.salaryMax, 75000);
  assert.equal(record.metadata.salaryCurrency, 'EUR');
  assert.equal(record.metadata.salaryInterval, 'yearly');
  assert.equal(record.metadata.salaryRaw, '50000-75000 EUR yearly');
  assert.equal(record.metadata.expiryDate, '2026-03-04T05:06:07.000Z');
});

test('B: invalid dates and malformed salary values become null instead of guessed data', () => {
  const record = adapter.normalizeJob(makeJob({
    pubDate: 'not-a-date',
    expiryDate: 'not-a-date',
    salaryMin: 'abc',
    salaryMax: -10,
    salaryCurrency: 'USDT',
    salaryPeriod: { bad: true }
  }));

  assert.equal(record.publishedDate, null);
  assert.equal(record.metadata.expiryDate, null);
  assert.equal(record.metadata.salaryMin, null);
  assert.equal(record.metadata.salaryMax, null);
  assert.equal(record.metadata.salaryCurrency, null);
  assert.equal(record.metadata.salaryInterval, null);
  assert.equal(record.metadata.salaryRaw, null);
});

test('B: explicit skills and tags are preserved, broad industry is not converted to skills', () => {
  const record = adapter.normalizeJob(makeJob({
    skills: ['JavaScript', 'React', 'JavaScript'],
    tags: ['frontend', 'remote'],
    jobIndustry: ['Engineering', 'Software']
  }));

  assert.deepEqual(record.skills, ['JavaScript', 'React']);
  assert.deepEqual(record.metadata.tags, ['frontend', 'remote']);
  assert.deepEqual(record.metadata.industry, ['Engineering', 'Software']);
});

test('B: safe application URL is preserved and unsafe application URL is rejected', () => {
  const safe = adapter.normalizeJob(makeJob({
    applicationUrl: 'https://careers.example.test/apply/1001'
  }));
  assert.equal(safe.metadata.applicationUrl, 'https://careers.example.test/apply/1001');

  for (const unsafe of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'file:///etc/passwd']) {
    const record = adapter.normalizeJob(makeJob({ applicationUrl: unsafe }));
    assert.equal(record.metadata.applicationUrl, null);
  }
});

test('B: provider provenance and fetched timestamp are retained', () => {
  const record = adapter.normalizeJob(makeJob());

  assert.equal(record.metadata.provider, 'jobicy');
  assert.equal(record.metadata.providerId, 'jobicy');
  assert.equal(record.provider, 'Jobicy');
  assert.equal(record.externalUrl, 'https://jobicy.com/jobs/1001-frontend-developer');
  assert.ok(record.metadata.fetchedAt);
  assert.equal(Number.isNaN(Date.parse(record.metadata.fetchedAt)), false);
});

// ---------------------------------------------------------------------------
// C. Pagination
// ---------------------------------------------------------------------------

test('C: cursor pagination follows nextCursor across multiple pages', async () => {
  const calls = installFetch((url) => {
    const cursor = new URL(url).searchParams.get('cursor');
    if (!cursor) {
      return jsonResponse(jobsPage([makeJob({ id: 1, url: 'https://jobicy.com/jobs/1' })], 'cursor-1', true));
    }
    if (cursor === 'cursor-1') {
      return jsonResponse(jobsPage([makeJob({ id: 2, url: 'https://jobicy.com/jobs/2' })], 'cursor-2', true));
    }
    return jsonResponse(jobsPage([makeJob({ id: 3, url: 'https://jobicy.com/jobs/3' })], null, false));
  });

  const records = await adapter.fetchJobs({ count: 1 }, { limitPerSync: 3 });

  assert.deepEqual(records.map(r => r.externalId), ['1', '2', '3']);
  assert.equal(calls.length, 3);
  assert.equal(new URL(calls[0].url).searchParams.get('cursor'), null);
  assert.equal(new URL(calls[1].url).searchParams.get('cursor'), 'cursor-1');
  assert.equal(new URL(calls[2].url).searchParams.get('cursor'), 'cursor-2');
});

test('C: configured limitPerSync limits records and pages', async () => {
  const calls = installFetch((url) => {
    const cursor = new URL(url).searchParams.get('cursor');
    const next = cursor ? `cursor-${Number(cursor.split('-')[1]) + 1}` : 'cursor-1';
    const id = cursor ? Number(cursor.split('-')[1]) + 1 : 1;
    return jsonResponse(jobsPage([
      makeJob({ id, url: `https://jobicy.com/jobs/${id}` }),
      makeJob({ id: id + 100, url: `https://jobicy.com/jobs/${id + 100}` })
    ], next, true));
  });

  const records = await adapter.fetchJobs({ count: 2 }, { limitPerSync: 5 });

  assert.equal(records.length, 5);
  assert.equal(calls.length, 3);
  const counts = calls.map(c => new URL(c.url).searchParams.get('count'));
  assert.deepEqual(counts, ['2', '2', '1']);
});

test('C: pagination is capped to prevent unbounded requests', async () => {
  let page = 0;
  const calls = installFetch(() => {
    page += 1;
    return jsonResponse(jobsPage([
      makeJob({ id: page, url: `https://jobicy.com/jobs/${page}` })
    ], `cursor-${page}`, true));
  });

  const records = await adapter.fetchJobs({ count: 1 }, { limitPerSync: 500 });

  assert.equal(calls.length, adapter.MAX_PAGES);
  assert.equal(records.length, adapter.MAX_PAGES);
});

test('C: empty next page stops pagination safely', async () => {
  const calls = installFetch((url) => {
    if (!new URL(url).searchParams.get('cursor')) {
      return jsonResponse(jobsPage([makeJob({ id: 1, url: 'https://jobicy.com/jobs/1' })], 'cursor-1', true));
    }
    return jsonResponse(jobsPage([], null, false));
  });

  const records = await adapter.fetchJobs({ count: 1 }, { limitPerSync: 5 });

  assert.equal(records.length, 1);
  assert.equal(calls.length, 2);
});

test('C: missing cursor stops after the first page', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob({ id: 1, url: 'https://jobicy.com/jobs/1' })
  ], undefined, true)));

  const records = await adapter.fetchJobs({ count: 1 }, { limitPerSync: 5 });

  assert.equal(records.length, 1);
  assert.equal(calls.length, 1);
});

test('C: hasMore false stops even if a cursor is present', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob({ id: 1, url: 'https://jobicy.com/jobs/1' })
  ], 'cursor-1', false)));

  const records = await adapter.fetchJobs({ count: 1 }, { limitPerSync: 5 });

  assert.equal(records.length, 1);
  assert.equal(calls.length, 1);
});

test('C: repeated cursor protection stops pagination', async () => {
  const calls = installFetch((url) => {
    const cursor = new URL(url).searchParams.get('cursor');
    const id = cursor ? 2 : 1;
    return jsonResponse(jobsPage([
      makeJob({ id, url: `https://jobicy.com/jobs/${id}` })
    ], 'same-cursor', true));
  });

  const records = await adapter.fetchJobs({ count: 1 }, { limitPerSync: 5 });

  assert.equal(records.length, 2);
  assert.equal(calls.length, 2);
});

test('C: configured initial cursor is sent and repeated initial cursor is rejected', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([
    makeJob({ id: 2, url: 'https://jobicy.com/jobs/2' })
  ], 'initial-cursor', true)));

  const records = await adapter.fetchJobs({ count: 1, cursor: 'initial-cursor' }, { limitPerSync: 5 });

  assert.equal(records.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).searchParams.get('cursor'), 'initial-cursor');
});

// ---------------------------------------------------------------------------
// D. Provider failures
// ---------------------------------------------------------------------------

test('D: HTTP 429 is reported with Retry-After and is not retried continuously', async () => {
  const calls = installFetch(() => jsonResponse(
    { success: false, message: 'slow down' },
    429,
    { 'Retry-After': '120' }
  ));

  await assert.rejects(
    () => adapter.fetchJobs({}),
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

test('D: HTTP 500 is surfaced as an HTTP error without retries', async () => {
  const calls = installFetch(() => jsonResponse('server error', 500));

  await assert.rejects(
    () => adapter.fetchJobs({}),
    err => err.code === 'HTTP_ERROR' && err.status === 500
  );
  assert.equal(calls.length, 1);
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
    () => adapter.fetchJobs({ timeoutMs: 100 }),
    err => err.code === 'TIMEOUT'
  );
});

test('D: network failure is wrapped with NETWORK_ERROR', async () => {
  installFetch(() => {
    throw new Error('socket hang up');
  });

  await assert.rejects(
    () => adapter.fetchJobs({}),
    err => err.code === 'NETWORK_ERROR' && /socket hang up/.test(err.message)
  );
});

test('D: malformed JSON is reported as MALFORMED_RESPONSE', async () => {
  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
    text: async () => 'not json'
  }));

  await assert.rejects(
    () => adapter.fetchJobs({}),
    err => err.code === 'MALFORMED_RESPONSE'
  );
});

// ---------------------------------------------------------------------------
// E. Security
// ---------------------------------------------------------------------------

test('E: HTML sanitization removes scripts, styles and unsafe elements while preserving readable text', () => {
  const html = [
    '<!-- hidden comment -->',
    '<style>body{display:none}</style>',
    '<script>alert("xss")</script>',
    '<iframe src="https://evil.example.test">frame content</iframe>',
    '<p>Build <strong>great</strong> products.</p>',
    '<ul><li>JavaScript</li><li>React</li></ul>',
    '<img src="x" onerror="alert(1)">'
  ].join('');

  const text = adapter.sanitizeHtml(html);

  assert.match(text, /Build great products\./);
  assert.match(text, /JavaScript/);
  assert.match(text, /React/);
  assert.doesNotMatch(text, /alert|display:none|iframe|onerror|hidden comment/i);
  assert.doesNotMatch(text, /<[^>]+>/);
});

test('E: unsafe URL attributes and encoded script tags are removed', () => {
  const withLink = adapter.sanitizeHtml(
    '<p>Apply <a href="javascript:alert(1)" onclick="alert(2)">here</a></p>'
  );
  assert.equal(withLink, 'Apply here');

  const encoded = adapter.sanitizeHtml('&lt;script&gt;alert(1)&lt;/script&gt;Safe text');
  assert.equal(encoded, 'Safe text');
  assert.doesNotMatch(encoded, /script|alert/i);
});

test('E: listing URL validation rejects unsafe schemes, credentials and arbitrary hosts', () => {
  const unsafe = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://jobicy.com/jobs/1',
    'https://user:pass@jobicy.com/jobs/1',
    'https://evil.example.test/jobs/1',
    'https://jobicy.com.evil.example.test/jobs/1',
    'https://eviljobicy.com/jobs/1',
    ''
  ];

  for (const value of unsafe) {
    assert.equal(adapter.validateListingUrl(value), null, `expected rejection for ${value}`);
  }
  assert.equal(
    adapter.validateListingUrl('https://jobicy.com/jobs/123'),
    'https://jobicy.com/jobs/123'
  );
  assert.equal(
    adapter.validateListingUrl('https://www.jobicy.com/jobs/123'),
    'https://www.jobicy.com/jobs/123'
  );
});

test('E: oversized provider content is truncated to DiscoveryRecord limits', () => {
  const hugeDescription = `<p>${'A'.repeat(10000)}<script>${'B'.repeat(1000)}</script></p>`;
  const record = adapter.normalizeJob(makeJob({
    jobTitle: 'T'.repeat(500),
    companyName: 'C'.repeat(500),
    jobDescription: hugeDescription,
    jobExcerpt: 'E'.repeat(1000),
    jobIndustry: Array.from({ length: 40 }, (_, i) => `Industry ${i}`),
    skills: Array.from({ length: 80 }, (_, i) => `Skill ${i}`),
    tags: Array.from({ length: 80 }, (_, i) => `Tag ${i}`),
    url: `https://jobicy.com/jobs/${'9'.repeat(1500)}`
  }));

  assert.equal(record.title.length, 200);
  assert.equal(record.description.length, 2000);
  assert.equal(record.metadata.companyName.length, 200);
  assert.equal(record.metadata.jobExcerpt.length, 500);
  assert.equal(record.metadata.industry.length, 20);
  assert.equal(record.skills.length, 50);
  assert.equal(record.metadata.tags.length, 50);
  assert.equal(record.metadata.providerId, 'jobicy');
  assert.equal(record.externalUrl.length <= 2048, true);
});

test('E: invalid metadata shapes are ignored safely', () => {
  const record = adapter.normalizeJob(makeJob({
    companyLogo: { url: 'https://evil.example.test/logo.png' },
    jobIndustry: { bad: true },
    jobType: 42,
    jobTypeSlugs: 'full-time',
    jobLevelSlugs: ['senior', 'unknown-level'],
    companySlug: { bad: true },
    skills: 'JavaScript',
    tags: { bad: true }
  }));

  assert.equal(record.metadata.companyLogo, null);
  assert.deepEqual(record.metadata.industry, []);
  assert.deepEqual(record.metadata.employmentType, []);
  assert.deepEqual(record.metadata.employmentTypeRaw, []);
  assert.deepEqual(record.metadata.levelSlugs, ['senior']);
  assert.equal(record.metadata.companySlug, null);
  assert.deepEqual(record.skills, []);
  assert.deepEqual(record.metadata.tags, []);
});

test('E: adapter requests only the fixed official Jobicy endpoint and never follows record URLs', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([makeJob()])));

  await adapter.fetchJobs({
    provider: 'jobicy',
    geo: 'usa',
    industry: 'engineering',
    level: 'senior',
    type: 'full-time',
    employer: 'acme-corp',
    order: 'newest',
    tag: 'react',
    count: 25
  });

  assert.equal(calls.length, 1);
  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://jobicy.com');
  assert.equal(requested.pathname, '/api/jobs');
  assert.equal(requested.searchParams.get('geo'), 'usa');
  assert.equal(requested.searchParams.get('industry'), 'engineering');
  assert.equal(requested.searchParams.get('level'), 'senior');
  assert.equal(requested.searchParams.get('type'), 'full-time');
  assert.equal(requested.searchParams.get('employer'), 'acme-corp');
  assert.equal(requested.searchParams.get('order'), 'newest');
  assert.equal(requested.searchParams.get('tag'), 'react');
  assert.equal(requested.searchParams.get('count'), '25');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);
});

test('E: invalid source filters are rejected before any request is made', () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  assert.throws(() => adapter.buildUrl({ provider: 'remotive' }), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl({ order: 'salary' }), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl({ level: 'expert' }), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl({ type: 'gig' }), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl({ tag: 'x' }), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl({ count: 'abc' }), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl({ cursor: 'x'.repeat(2049) }), err => err.code === 'INVALID_CONFIG');
  assert.equal(calls.length, 0);
});

test('E: non-official API URLs are rejected by apiFetch', async () => {
  const calls = installFetch(() => jsonResponse(jobsPage([])));

  await assert.rejects(
    () => adapter.apiFetch('https://evil.example.test/api/jobs'),
    err => err.code === 'INVALID_URL'
  );
  await assert.rejects(
    () => adapter.apiFetch('http://jobicy.com/api/jobs'),
    err => err.code === 'INVALID_URL'
  );
  await assert.rejects(
    () => adapter.apiFetch('https://jobicy.com/api/jobs/other'),
    err => err.code === 'INVALID_URL'
  );
  assert.equal(calls.length, 0);
});
