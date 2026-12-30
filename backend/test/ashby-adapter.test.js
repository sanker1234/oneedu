const test = require('node:test');
const assert = require('node:assert/strict');

const adapter = require('../adapters/ashby');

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
    id: `ashby-${id}`,
    title: `Ashby Role ${id}`,
    location: 'Austin, TX',
    secondaryLocations: [
      { location: 'Remote (US)' },
      { location: 'Austin, TX' }
    ],
    department: 'Engineering',
    team: 'Platform',
    isListed: true,
    isRemote: false,
    workplaceType: 'Hybrid',
    employmentType: 'Full-time',
    descriptionHtml: '<p>Build <strong>reliable</strong> systems.</p><script>alert(1)</script>',
    descriptionPlain: 'Build reliable systems.',
    publishedAt: '2026-01-02T03:04:05.000Z',
    jobUrl: `https://jobs.ashbyhq.com/acme/ashby-${id}`,
    applyUrl: `https://jobs.ashbyhq.com/acme/ashby-${id}/application`,
    ...overrides
  };
}

test.beforeEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

test.afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
});

// ---------------------------------------------------------------------------
// A. Configuration and API request behavior
// ---------------------------------------------------------------------------

test('A: valid job board listing is normalized into a job payload', async () => {
  const calls = installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [makeJob(101)]
  }));

  const records = await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme'
  });

  assert.equal(calls.length, 1);
  assert.equal(records.length, 1);

  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://api.ashbyhq.com');
  assert.equal(requested.pathname, '/posting-api/job-board/acme');
  assert.equal(requested.search, '');
  assert.deepEqual([...requested.searchParams.keys()], []);
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.deepEqual(calls[0].options.headers, { Accept: 'application/json' });
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);
  assert.ok(calls[0].options.signal, 'request must use an AbortController signal');

  const record = records[0];
  assert.equal(record.contentType, 'job');
  assert.equal(record.externalId, 'ashby-101');
  assert.equal(record.provider, 'Ashby');
  assert.equal(record.title, 'Ashby Role 101');
  assert.equal(record.description, 'Build reliable systems.');
  assert.deepEqual(record.skills, []);
  assert.equal(record.externalUrl, 'https://jobs.ashbyhq.com/acme/ashby-101');
  assert.equal(record.canonicalUrl, 'https://jobs.ashbyhq.com/acme/ashby-101');
  assert.ok(record.publishedDate instanceof Date);
  assert.equal(record.publishedDate.toISOString(), '2026-01-02T03:04:05.000Z');
  assert.ok(record.lastCheckedDate instanceof Date);

  const metadata = record.metadata;
  assert.equal(metadata.provider, 'ashby');
  assert.equal(metadata.providerId, 'ashby');
  assert.equal(metadata.jobBoardName, 'acme');
  assert.equal(metadata.companyName, null);
  assert.equal(metadata.location, 'Austin, TX');
  assert.equal(metadata.geo, 'Austin, TX');
  assert.deepEqual(metadata.secondaryLocations, ['Remote (US)']);
  assert.equal(metadata.department, 'Engineering');
  assert.equal(metadata.team, 'Platform');
  assert.equal(metadata.isListed, true);
  assert.equal(metadata.isRemote, false);
  assert.equal(metadata.workplaceType, 'Hybrid');
  assert.deepEqual(metadata.employmentType, ['Full-time']);
  assert.equal(metadata.publishedAt, '2026-01-02T03:04:05.000Z');
  assert.equal(metadata.applicationUrl, 'https://jobs.ashbyhq.com/acme/ashby-101/application');
  assert.equal(metadata.salaryRaw, null);
  assert.equal(metadata.salaryMin, null);
  assert.equal(metadata.salaryMax, null);
  assert.deepEqual(metadata.compensationComponents, []);
  assert.ok(metadata.fetchedAt);
  assert.equal('skills' in metadata, false);
  assert.equal(metadata.expiryDate, undefined);
});

test('A: includeCompensation=true adds only the documented query parameter', async () => {
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));

  await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    includeCompensation: true
  });

  assert.equal(calls.length, 1);
  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://api.ashbyhq.com');
  assert.equal(requested.pathname, '/posting-api/job-board/acme');
  assert.equal(requested.search, '?includeCompensation=true');
  assert.deepEqual([...requested.searchParams.entries()], [['includeCompensation', 'true']]);
});

test('A: string boolean includeCompensation values are accepted for sanitized configs', async () => {
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));

  await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    includeCompensation: 'true'
  });
  assert.equal(new URL(calls[0].url).search, '?includeCompensation=true');

  const calls2 = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));
  await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    includeCompensation: 'false'
  });
  assert.equal(new URL(calls2[0].url).search, '');

  const calls3 = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));
  await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    includeCompensation: false
  });
  assert.equal(new URL(calls3[0].url).search, '');
});

test('A: invalid includeCompensation value is rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const includeCompensation of ['yes', '1', 1, {}, []]) {
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme', includeCompensation }),
      err => err.code === 'INVALID_CONFIG'
    );
    assert.throws(
      () => adapter.buildUrl({ provider: 'ashby', jobBoardName: 'acme', includeCompensation }),
      err => err.code === 'INVALID_CONFIG'
    );
  }
  assert.equal(calls.length, 0);
});

test('A: buildUrl trims a valid board name and keeps the fixed official host/path', () => {
  assert.equal(
    adapter.buildUrl({ provider: 'ashby', jobBoardName: '  acme_corp-2  ' }),
    'https://api.ashbyhq.com/posting-api/job-board/acme_corp-2'
  );
  assert.equal(adapter.normalizeJobBoardName('acme'), 'acme');
  assert.equal(adapter.normalizeJobBoardName(12345), '12345');
});

test('A: missing or empty board name is rejected before URL construction', async () => {
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));

  for (const config of [
    {},
    { provider: 'ashby' },
    { provider: 'ashby', jobBoardName: '' },
    { provider: 'ashby', jobBoardName: '   ' },
    { provider: 'ashby', jobBoardName: null }
  ]) {
    await assert.rejects(
      () => adapter.fetchJobs(config),
      err => err.code === 'INVALID_CONFIG' && /jobBoardName/i.test(err.message)
    );
    await assert.rejects(() => adapter.apiFetch(adapter.ASHBY_ORIGIN), err => err.code === 'INVALID_URL');
  }
  assert.equal(calls.length, 0);
});

test('A: invalid board names are rejected before URL construction', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  const invalidNames = [
    '../acme',
    'acme/extra',
    'acme?includeCompensation=true',
    'acme#fragment',
    'acme board',
    '@acme',
    'acme.com',
    'acme%2F..',
    'https://evil.example.test',
    'a'.repeat(101),
    '-acme',
    '_acme'
  ];

  for (const jobBoardName of invalidNames) {
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'ashby', jobBoardName }),
      err => err.code === 'INVALID_CONFIG',
      `expected INVALID_CONFIG for ${jobBoardName}`
    );
    assert.throws(
      () => adapter.buildUrl({ provider: 'ashby', jobBoardName }),
      err => err.code === 'INVALID_CONFIG'
    );
  }
  assert.equal(calls.length, 0);
});

test('A: malformed apiConfig and mismatched provider are rejected', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const config of [null, undefined, [], 'acme', 42]) {
    await assert.rejects(
      () => adapter.fetchJobs(config),
      err => err.code === 'INVALID_CONFIG' || /jobBoardName/i.test(err.message)
    );
  }
  assert.throws(() => adapter.buildUrl(null), err => err.code === 'INVALID_CONFIG');
  assert.throws(() => adapter.buildUrl([]), err => err.code === 'INVALID_CONFIG');

  for (const provider of ['greenhouse', 'lever', 'jobicy']) {
    await assert.rejects(
      () => adapter.fetchJobs({ provider, jobBoardName: 'acme' }),
      err => err.code === 'INVALID_CONFIG'
    );
  }
  assert.equal(calls.length, 0);
});

test('A: malformed JSON response is rejected', async () => {
  installFetch(() => jsonResponse('{not valid json', 200));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
    err => err.code === 'MALFORMED_RESPONSE'
  );
});

test('A: missing or invalid response structure is rejected', async () => {
  for (const body of [
    null,
    [],
    'string',
    {},
    { apiVersion: '1' },
    { apiVersion: '1', jobs: {} },
    { apiVersion: '1', jobs: 'not-an-array' },
    { jobs: null }
  ]) {
    installFetch(() => jsonResponse(body, 200));
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
      err => err.code === 'MALFORMED_RESPONSE',
      `expected MALFORMED_RESPONSE for ${JSON.stringify(body)}`
    );
  }
});

test('A: empty jobs array returns no records', async () => {
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));

  const records = await adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' });

  assert.equal(calls.length, 1);
  assert.deepEqual(records, []);
});

// ---------------------------------------------------------------------------
// B. Provider response normalization
// ---------------------------------------------------------------------------

test('B: missing provider IDs, titles or job URLs are skipped', async () => {
  installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [
      makeJob(1),
      makeJob(2, { id: undefined }),
      makeJob(3, { id: '' }),
      makeJob(4, { id: 'bad id with spaces' }),
      makeJob(5, { title: undefined }),
      makeJob(6, { title: '   ' }),
      makeJob(7, { jobUrl: undefined }),
      makeJob(8, { jobUrl: 'javascript:alert(1)' }),
      makeJob(9, { jobUrl: 'http://127.0.0.1/jobs' }),
      makeJob(10), 
      null,
      'raw-string',
      []
    ]
  }));

  const records = await adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' });
  assert.deepEqual(records.map(record => record.externalId), ['ashby-1', 'ashby-10']);
});

test('B: isListed=false is excluded while true or missing is retained', async () => {
  installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [
      makeJob(201, { isListed: false }),
      makeJob(202, { isListed: true }),
      makeJob(203, { isListed: undefined }),
      makeJob(204, { isListed: null })
    ]
  }));

  const records = await adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' });
  assert.deepEqual(records.map(record => record.externalId), ['ashby-202', 'ashby-203', 'ashby-204']);
  assert.equal(records[0].metadata.isListed, true);
  assert.equal(records[1].metadata.isListed, null);
  assert.equal(records[2].metadata.isListed, null);

  assert.equal(adapter.normalizeJob(makeJob(205, { isListed: false })), null);
});

test('B: duplicate provider IDs in one response produce one record and keep the first', async () => {
  installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [
      makeJob(301, { title: 'First Occurrence' }),
      makeJob(301, { title: 'Second Occurrence' }),
      makeJob(302, { title: 'Other Role' })
    ]
  }));

  const records = await adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' });

  assert.deepEqual(records.map(record => record.externalId), ['ashby-301', 'ashby-302']);
  assert.equal(records[0].title, 'First Occurrence');
});

test('B: missing optional fields are normalized to null/empty values without invention', () => {
  const record = adapter.normalizeJob({
    id: 'only-required',
    title: 'Minimal Role',
    jobUrl: 'https://jobs.ashbyhq.com/acme/only-required'
  }, { jobBoardName: 'acme', includeCompensation: false });

  assert.ok(record);
  assert.equal(record.externalId, 'only-required');
  assert.equal(record.description, null);
  assert.equal(record.publishedDate, null);
  assert.deepEqual(record.skills, []);

  const metadata = record.metadata;
  assert.equal(metadata.jobBoardName, 'acme');
  assert.equal(metadata.companyName, null);
  assert.equal(metadata.location, null);
  assert.equal(metadata.geo, null);
  assert.deepEqual(metadata.secondaryLocations, []);
  assert.equal(metadata.address, null);
  assert.equal(metadata.department, null);
  assert.equal(metadata.team, null);
  assert.equal(metadata.isListed, null);
  assert.equal(metadata.isRemote, null);
  assert.equal(metadata.workplaceType, null);
  assert.deepEqual(metadata.employmentType, []);
  assert.equal(metadata.publishedAt, null);
  assert.equal(metadata.compensationTierSummary, null);
  assert.equal(metadata.compensationSalarySummary, null);
  assert.equal(metadata.salaryRaw, null);
  assert.equal(metadata.salaryMin, null);
  assert.equal(metadata.salaryMax, null);
  assert.equal(metadata.salaryCurrency, null);
  assert.equal(metadata.salaryInterval, null);
  assert.equal(metadata.salaryPeriod, null);
  assert.deepEqual(metadata.compensationComponents, []);
  assert.equal(metadata.applicationUrl, null);
  assert.equal(metadata.expiryDate, undefined);
  assert.equal('skills' in metadata, false);
});

test('B: descriptionPlain is preferred and sanitized; descriptionHtml is a fallback', () => {
  const preferred = adapter.normalizeJob(makeJob(401, {
    descriptionPlain: '  Plain   <b>preferred</b> description <script>alert(1)</script>  ',
    descriptionHtml: '<p>HTML fallback</p>'
  }));
  assert.equal(preferred.description, 'Plain preferred description');

  const fallback = adapter.normalizeJob(makeJob(402, {
    descriptionPlain: '   ',
    descriptionHtml: '<p>Build <strong>great</strong> products.</p><script>alert(1)</script>'
  }));
  assert.equal(fallback.description, 'Build great products.');

  const empty = adapter.normalizeJob(makeJob(403, {
    descriptionPlain: undefined,
    descriptionHtml: '<script>alert(1)</script>'
  }));
  assert.equal(empty.description, null);
});

test('B: location, secondary locations and address are mapped without inference', () => {
  const record = adapter.normalizeJob(makeJob(501, {
    location: '  New York, NY  ',
    secondaryLocations: [
      { location: 'Boston, MA' },
      'Chicago, IL',
      { location: 'new york, ny' },
      { location: 'Boston, MA' },
      { location: '' },
      null
    ],
    address: {
      postalAddress: {
        addressLocality: 'New York',
        addressRegion: 'NY',
        addressCountry: 'USA'
      }
    }
  }));

  assert.equal(record.metadata.location, 'New York, NY');
  assert.equal(record.metadata.geo, 'New York, NY');
  assert.deepEqual(record.metadata.secondaryLocations, ['Boston, MA', 'Chicago, IL']);
  assert.deepEqual(record.metadata.address, {
    locality: 'New York',
    region: 'NY',
    country: 'USA'
  });

  const flatAddress = adapter.normalizeJob(makeJob(502, {
    address: { addressLocality: 'London', addressRegion: null, addressCountry: 'UK' }
  }));
  assert.deepEqual(flatAddress.metadata.address, { locality: 'London', region: null, country: 'UK' });

  const noAddress = adapter.normalizeJob(makeJob(503, { address: {} }));
  assert.equal(noAddress.metadata.address, null);
});

test('B: department/team are bounded and mapped only when supplied', () => {
  const record = adapter.normalizeJob(makeJob(601, {
    department: '<b>Product</b> &amp; Design',
    team: 'Growth'
  }));
  assert.equal(record.metadata.department, 'Product & Design');
  assert.equal(record.metadata.team, 'Growth');

  const long = adapter.normalizeJob(makeJob(602, {
    department: 'D'.repeat(500),
    team: 'T'.repeat(500)
  }));
  assert.equal(long.metadata.department.length, 200);
  assert.equal(long.metadata.team.length, 200);
});

test('B: isRemote, workplaceType and employmentType are mapped only when explicitly supplied', () => {
  const explicit = adapter.normalizeJob(makeJob(701, {
    isRemote: true,
    workplaceType: 'Remote',
    employmentType: 'Contract'
  }));
  assert.equal(explicit.metadata.isRemote, true);
  assert.equal(explicit.metadata.workplaceType, 'Remote');
  assert.deepEqual(explicit.metadata.employmentType, ['Contract']);

  const nonBoolean = adapter.normalizeJob(makeJob(702, {
    isRemote: 'true',
    workplaceType: '   ',
    employmentType: { type: 'Full-time' }
  }));
  assert.equal(nonBoolean.metadata.isRemote, null);
  assert.equal(nonBoolean.metadata.workplaceType, null);
  assert.deepEqual(nonBoolean.metadata.employmentType, []);

  const noInference = adapter.normalizeJob(makeJob(703, {
    title: 'Remote Software Engineer',
    location: 'Remote',
    isRemote: undefined,
    workplaceType: undefined,
    employmentType: undefined,
    descriptionPlain: 'Fully remote role requiring JavaScript, React and SQL.'
  }));
  assert.equal(noInference.metadata.isRemote, null);
  assert.equal(noInference.metadata.workplaceType, null);
  assert.deepEqual(noInference.metadata.employmentType, []);
});

test('B: publishedAt maps valid dates and ignores invalid values', () => {
  const iso = adapter.normalizeJob(makeJob(801, { publishedAt: '2026-01-02T03:04:05.393+00:00' }));
  assert.equal(iso.publishedDate.toISOString(), '2026-01-02T03:04:05.393Z');
  assert.equal(iso.metadata.publishedAt, '2026-01-02T03:04:05.393Z');

  for (const publishedAt of [undefined, null, '', 'not-a-date', {}, true]) {
    const record = adapter.normalizeJob(makeJob(802, { publishedAt }));
    assert.equal(record.publishedDate, null);
    assert.equal(record.metadata.publishedAt, null);
  }
});

test('B: compensation is ignored unless explicitly enabled and supplied', async () => {
  const compensation = {
    compensationTierSummary: 'Tier 1: $100,000 - $150,000',
    scrapeableCompensationSalarySummary: '$100,000 - $150,000 USD/year',
    summaryComponents: [
      {
        compensationType: 'Salary',
        interval: 'YEAR',
        currencyCode: 'USD',
        minValue: 100000,
        maxValue: 150000,
        summary: 'Base salary'
      },
      {
        compensationType: 'Bonus',
        interval: 'YEAR',
        currencyCode: 'USD',
        minValue: 10000,
        maxValue: 20000,
        summary: 'Annual bonus'
      }
    ]
  };

  // fetchJobs defaults to omitting compensation even if the response includes it.
  const calls = installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [makeJob(901, { compensation })]
  }));
  const disabled = await adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' });
  assert.equal(new URL(calls[0].url).search, '');
  assert.equal(disabled[0].metadata.salaryRaw, null);
  assert.equal(disabled[0].metadata.salaryMin, null);
  assert.equal(disabled[0].metadata.compensationTierSummary, null);
  assert.deepEqual(disabled[0].metadata.compensationComponents, []);

  const explicitOff = adapter.normalizeJob(makeJob(902, { compensation }), {
    includeCompensation: false
  });
  assert.equal(explicitOff.metadata.salaryRaw, null);
  assert.deepEqual(explicitOff.metadata.compensationComponents, []);
});

test('B: compensation maps when includeCompensation is enabled and returned', async () => {
  const compensation = {
    compensationTierSummary: 'Tier 1: $100,000 - $150,000',
    scrapeableCompensationSalarySummary: '$100,000 - $150,000 USD/year',
    summaryComponents: [
      {
        compensationType: 'Salary',
        interval: 'YEAR',
        currencyCode: 'USD',
        minValue: 100000,
        maxValue: 150000,
        summary: 'Base salary'
      },
      {
        compensationType: 'Bonus',
        interval: 'YEAR',
        currencyCode: 'USD',
        minValue: 10000,
        maxValue: 20000,
        summary: 'Annual bonus'
      }
    ]
  };
  const calls = installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [makeJob(1001, { compensation })]
  }));

  const records = await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    includeCompensation: true
  });

  assert.equal(new URL(calls[0].url).search, '?includeCompensation=true');
  const metadata = records[0].metadata;
  assert.equal(metadata.compensationTierSummary, 'Tier 1: $100,000 - $150,000');
  assert.equal(metadata.compensationSalarySummary, '$100,000 - $150,000 USD/year');
  assert.equal(metadata.salaryRaw, '$100,000 - $150,000 USD/year');
  assert.equal(metadata.salaryMin, 100000);
  assert.equal(metadata.salaryMax, 150000);
  assert.equal(metadata.salaryCurrency, 'USD');
  assert.equal(metadata.salaryInterval, 'year');
  assert.equal(metadata.salaryPeriod, 'year');
  assert.equal(metadata.compensationComponents.length, 2);
  assert.deepEqual(metadata.compensationComponents[0], {
    type: 'Salary',
    summary: 'Base salary',
    interval: 'year',
    currency: 'USD',
    min: 100000,
    max: 150000
  });
});

test('B: compensation tiers components are used and salaryRaw falls back to structured range', () => {
  const record = adapter.normalizeJob(makeJob(1101, {
    compensation: {
      compensationTiers: [
        { components: [] },
        {
          components: [
            {
              compensationType: 'Salary',
              interval: 'MONTH',
              currencyCode: 'eur',
              minValue: '5000',
              maxValue: 7000
            }
          ]
        }
      ]
    }
  }), { includeCompensation: true });

  assert.equal(record.metadata.salaryRaw, '5000-7000 EUR month');
  assert.equal(record.metadata.salaryMin, 5000);
  assert.equal(record.metadata.salaryMax, 7000);
  assert.equal(record.metadata.salaryCurrency, 'EUR');
  assert.equal(record.metadata.salaryInterval, 'month');
  assert.equal(record.metadata.salaryPeriod, 'month');
  assert.equal(record.metadata.compensationTierSummary, null);
  assert.equal(record.metadata.compensationSalarySummary, null);
});

test('B: missing or invalid compensation is not invented', () => {
  for (const compensation of [
    undefined,
    null,
    'competitive',
    [],
    {},
    { compensationTierSummary: {} },
    { summaryComponents: [{ compensationType: 'Salary', minValue: -1, maxValue: -5 }] },
    { compensationTierSummary: '   ', scrapeableCompensationSalarySummary: '   ' }
  ]) {
    const record = adapter.normalizeJob(makeJob(1201, { compensation }), {
      includeCompensation: true
    });
    assert.equal(record.metadata.compensationTierSummary, null);
    assert.equal(record.metadata.compensationSalarySummary, null);
    assert.equal(record.metadata.salaryRaw, null);
    assert.equal(record.metadata.salaryMin, null);
    assert.equal(record.metadata.salaryMax, null);
    assert.equal(record.metadata.salaryCurrency, null);
    assert.equal(record.metadata.salaryInterval, null);
    assert.equal(record.metadata.salaryPeriod, null);
    assert.deepEqual(record.metadata.compensationComponents, []);
  }
});

test('B: compensation components and summaries are bounded', () => {
  const components = Array.from({ length: 30 }, (_, index) => ({
    compensationType: 'Salary',
    interval: 'YEAR',
    currencyCode: 'USD',
    minValue: 10000 + index,
    maxValue: 20000 + index,
    summary: `Component ${index} ` + 'S'.repeat(500)
  }));
  const record = adapter.normalizeJob(makeJob(1301, {
    compensation: {
      compensationTierSummary: 'T'.repeat(2000),
      scrapeableCompensationSalarySummary: 'S'.repeat(2000),
      summaryComponents: components
    }
  }), { includeCompensation: true });

  assert.equal(record.metadata.compensationTierSummary.length, 500);
  assert.equal(record.metadata.compensationSalarySummary.length, 500);
  assert.equal(record.metadata.salaryRaw.length, 200);
  assert.equal(record.metadata.compensationComponents.length, 10);
  for (const component of record.metadata.compensationComponents) {
    assert.ok(component.summary.length <= 300);
  }
});

test('B: title and description fields are bounded and sanitized', () => {
  const record = adapter.normalizeJob(makeJob(1401, {
    title: `<b>${'T'.repeat(500)}</b>`,
    descriptionPlain: `${'D'.repeat(5000)}`
  }));
  assert.equal(record.title.length, 200);
  assert.equal(record.description.length, 2000);
  assert.doesNotMatch(record.title, /<[^>]+>/);
});

test('B: invalid application URLs are dropped without affecting the record', () => {
  for (const applyUrl of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'http://localhost/apply',
    'http://127.0.0.1/apply',
    'http://169.254.169.254/latest/meta-data',
    'https://user:pass@jobs.ashbyhq.com/acme/1/apply',
    'not a url',
    ''
  ]) {
    const record = adapter.normalizeJob(makeJob(1501, { applyUrl }));
    assert.ok(record, `record should survive invalid applyUrl ${applyUrl}`);
    assert.equal(record.metadata.applicationUrl, null);
  }
});

test('B: normalizeJob accepts a provider name string option', () => {
  const record = adapter.normalizeJob(makeJob(1601), 'Ashby Acme');
  assert.equal(record.provider, 'Ashby Acme');
  assert.equal(record.metadata.jobBoardName, null);
  assert.equal(record.metadata.salaryRaw, null);
});

test('B: normalizeJobs skips invalid entries and deduplicates provider IDs', () => {
  const records = adapter.normalizeJobs([
    makeJob(1701, { title: 'First Title' }),
    makeJob(1701, { title: 'Duplicate' }),
    makeJob(1702, { isListed: false }),
    makeJob(1703, { title: '' }),
    null,
    makeJob(1704, { title: 'Survivor' })
  ], { jobBoardName: 'acme', includeCompensation: false });

  assert.deepEqual(records.map(record => record.externalId), ['ashby-1701', 'ashby-1704']);
  assert.equal(records[0].title, 'First Title');
  assert.deepEqual(adapter.normalizeJobs(null), []);
  assert.deepEqual(adapter.normalizeJobs('not-array'), []);
});

// ---------------------------------------------------------------------------
// C. Limits and bounded processing
// ---------------------------------------------------------------------------

test('C: context limitPerSync bounds processed records and overrides config limits', async () => {
  const jobs = Array.from({ length: 8 }, (_, index) => makeJob(index + 1));
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs }));

  const records = await adapter.fetchJobs(
    { provider: 'ashby', jobBoardName: 'acme', limit: 6, limitPerSync: 5 },
    { limitPerSync: 2 }
  );

  assert.equal(calls.length, 1);
  assert.deepEqual(records.map(record => record.externalId), ['ashby-1', 'ashby-2']);
});

test('C: config limitPerSync and limit are used when context override is absent', async () => {
  const jobs = Array.from({ length: 4 }, (_, index) => makeJob(index + 1));

  installFetch(() => jsonResponse({ apiVersion: '1', jobs }));
  const fromConfigLimitPerSync = await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    limitPerSync: 3
  });
  assert.deepEqual(
    fromConfigLimitPerSync.map(record => record.externalId),
    ['ashby-1', 'ashby-2', 'ashby-3']
  );

  installFetch(() => jsonResponse({ apiVersion: '1', jobs }));
  const fromConfigLimit = await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    limit: 1
  });
  assert.deepEqual(fromConfigLimit.map(record => record.externalId), ['ashby-1']);
});

test('C: limit is capped at MAX_LIMIT to prevent unbounded processing', async () => {
  const jobs = Array.from(
    { length: adapter.MAX_LIMIT + 25 },
    (_, index) => makeJob(index + 1)
  );
  installFetch(() => jsonResponse({ apiVersion: '1', jobs }));

  const records = await adapter.fetchJobs(
    { provider: 'ashby', jobBoardName: 'acme' },
    { limitPerSync: 10000 }
  );

  assert.equal(records.length, adapter.MAX_LIMIT);
  assert.equal(records[0].externalId, 'ashby-1');
  assert.equal(records[records.length - 1].externalId, `ashby-${adapter.MAX_LIMIT}`);
});

test('C: invalid limits are rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const badLimit of [0, -1, 1.5, 'abc', {}, []]) {
    await assert.rejects(
      () => adapter.fetchJobs(
        { provider: 'ashby', jobBoardName: 'acme' },
        { limitPerSync: badLimit }
      ),
      err => err.code === 'INVALID_CONFIG'
    );
  }

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme', limit: 0 }),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.equal(calls.length, 0);
});

test('C: oversized response is rejected by Content-Length before reading the body', async () => {
  let textCalled = false;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    headers: {
      get: name => (
        String(name).toLowerCase() === 'content-length'
          ? String(adapter.MAX_RESPONSE_BYTES + 1)
          : null
      )
    },
    text: async () => {
      textCalled = true;
      return '{}';
    }
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(textCalled, false);
});

test('C: oversized response body without Content-Length is rejected', async () => {
  const huge = JSON.stringify({
    apiVersion: '1',
    jobs: [{ id: '1', title: 'Role', jobUrl: 'https://jobs.ashbyhq.com/acme/1', padding: 'x'.repeat(adapter.MAX_RESPONSE_BYTES + 10) }]
  });
  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => huge
  }));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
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
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(cancelled, true);
  assert.equal(reads > 1, true);
});

// ---------------------------------------------------------------------------
// D. Provider failures
// ---------------------------------------------------------------------------

test('D: HTTP 404 is surfaced as a clear HTTP error without retries', async () => {
  const calls = installFetch(() => jsonResponse({ error: 'Not found' }, 404));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'missing-board' }),
    err => err.code === 'HTTP_ERROR' && err.status === 404 && /not found/i.test(err.message)
  );
  assert.equal(calls.length, 1);
});

test('D: HTTP 429 is reported with Retry-After and is not retried', async () => {
  const calls = installFetch(() => jsonResponse(
    { error: 'slow down' },
    429,
    { 'Retry-After': '120' }
  ));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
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

test('D: HTTP 5xx is surfaced as an HTTP error without retries', async () => {
  for (const status of [500, 502, 503]) {
    const calls = installFetch(() => jsonResponse('<html>server error</html>', status));

    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
      err => err.code === 'HTTP_ERROR' && err.status === status
    );
    assert.equal(calls.length, 1);
  }
});

test('D: other HTTP errors are surfaced with bounded sanitized snippets', async () => {
  installFetch(() => jsonResponse(
    `<script>alert(1)</script>${'X'.repeat(10000)}`,
    400
  ));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
    err => err.code === 'HTTP_ERROR' &&
      err.status === 400 &&
      err.message.length < 300 &&
      /alert/.test(err.message) === false
  );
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
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme', timeoutMs: 100 }),
    err => err.code === 'TIMEOUT'
  );
});

test('D: invalid timeout is rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme', timeoutMs: 'abc' }),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.equal(calls.length, 0);
});

test('D: network failure is wrapped with NETWORK_ERROR', async () => {
  installFetch(() => {
    throw new Error('socket hang up');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
    err => err.code === 'NETWORK_ERROR' && /socket hang up/.test(err.message)
  );
});

test('D: redirect responses are rejected because redirect is set to error', async () => {
  const calls = installFetch((url, options) => {
    assert.equal(options.redirect, 'error');
    throw new TypeError('unexpected redirect');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' }),
    err => err.code === 'NETWORK_ERROR' && /redirect/i.test(err.message)
  );
  assert.equal(calls.length, 1);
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

test('E: encoded markup and HTML entities cannot survive as tags', () => {
  const encoded = adapter.sanitizeHtml('&lt;script&gt;alert(1)&lt;/script&gt;Safe text');
  assert.equal(encoded, 'Safe text');
  assert.doesNotMatch(encoded, /script|alert/i);

  assert.equal(adapter.sanitizeHtml(null, 100), '');
  assert.equal(adapter.sanitizeHtml(123, 100), '');
});

test('E: listing and application URL validation rejects unsafe URLs and internal hosts', () => {
  const unsafe = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://jobs.ashbyhq.com/acme/1',
    'https://user:pass@jobs.ashbyhq.com/acme/1',
    'http://localhost/jobs/1',
    'http://localhost:3000/jobs/1',
    'http://127.0.0.1/jobs/1',
    'http://10.0.0.1/jobs/1',
    'http://169.254.169.254/latest/meta-data',
    'http://192.168.1.1/jobs/1',
    'http://172.16.0.1/jobs/1',
    'http://100.64.0.1/jobs/1',
    'http://[::1]/jobs/1',
    'http://service.local/jobs/1',
    'not a url',
    '',
    `https://jobs.ashbyhq.com/${'a'.repeat(2100)}`
  ];

  for (const value of unsafe) {
    assert.equal(adapter.validateListingUrl(value), null, `expected listing rejection for ${value}`);
    assert.equal(adapter.validateApplicationUrl(value), null, `expected apply rejection for ${value}`);
  }

  assert.equal(
    adapter.validateListingUrl('https://jobs.ashbyhq.com/acme/123'),
    'https://jobs.ashbyhq.com/acme/123'
  );
  assert.equal(
    adapter.validateApplicationUrl('https://jobs.ashbyhq.com/acme/123/application'),
    'https://jobs.ashbyhq.com/acme/123/application'
  );
});

test('E: non-official Ashby API URLs and unsupported query parameters are rejected', async () => {
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [] }));

  const rejectedUrls = [
    'https://evil.example.test/posting-api/job-board/acme',
    'http://api.ashbyhq.com/posting-api/job-board/acme',
    'https://api.ashbyhq.com.evil.example.test/posting-api/job-board/acme',
    'https://api.eu.ashbyhq.com/posting-api/job-board/acme',
    'https://api.ashbyhq.com/posting-api/job-board/',
    'https://api.ashbyhq.com/posting-api/job-board/acme/extra',
    'https://api.ashbyhq.com/posting-api/job-board/../jobs',
    'https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=yes',
    'https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true&includeCompensation=true',
    'https://api.ashbyhq.com/posting-api/job-board/acme?includeCompensation=true&limit=10',
    'https://api.ashbyhq.com/posting-api/job-board/acme?limit=10',
    'https://api.ashbyhq.com/posting-api/job-board/acme?offset=10',
    'https://api.ashbyhq.com/other/path',
    'https://user:pass@api.ashbyhq.com/posting-api/job-board/acme',
    'https://api.ashbyhq.com:444/posting-api/job-board/acme',
    'not a url'
  ];

  for (const url of rejectedUrls) {
    assert.throws(() => adapter.validateRequestUrl(url), err => err.code === 'INVALID_URL', url);
    await assert.rejects(() => adapter.apiFetch(url), err => err.code === 'INVALID_URL', url);
  }
  assert.equal(calls.length, 0);
});

test('E: adapter never fetches provider-supplied listing or application URLs', async () => {
  const calls = installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [makeJob(1801, {
      jobUrl: 'https://jobs.ashbyhq.com/acme/1801',
      applyUrl: 'https://jobs.ashbyhq.com/acme/1801/application',
      descriptionHtml: '<img src="https://evil.example.test/tracker.png">'
    })]
  }));

  const records = await adapter.fetchJobs({ provider: 'ashby', jobBoardName: 'acme' });

  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).origin, 'https://api.ashbyhq.com');
  assert.equal(
    calls.some(call => /jobs\.ashbyhq\.com|evil\.example\.test/.test(call.url)),
    false
  );
  assert.equal(records.length, 1);
  assert.doesNotMatch(records[0].description, /evil\.example\.test|tracker/i);
});

test('E: adapter never sends credentials or accepts secret config keys as request data', async () => {
  const calls = installFetch(() => jsonResponse({ apiVersion: '1', jobs: [makeJob(1901)] }));

  await adapter.fetchJobs({
    provider: 'ashby',
    jobBoardName: 'acme',
    apiKey: 'should-not-be-used',
    token: 'should-not-be-used'
  });

  assert.equal(calls.length, 1);
  const serialized = JSON.stringify(calls[0].options);
  assert.doesNotMatch(serialized, /should-not-be-used/);
  assert.doesNotMatch(calls[0].url, /should-not-be-used/);
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);
});

test('E: syncAshby alias returns a bounded summary and records', async () => {
  installFetch(() => jsonResponse({
    apiVersion: '1',
    jobs: [makeJob(2001), makeJob(2002)]
  }));

  const result = await adapter.syncAshby({ provider: 'ashby', jobBoardName: 'acme' });

  assert.equal(result.success, true);
  assert.equal(result.imported, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.errors, 0);
  assert.equal(result.records.length, 2);
  assert.equal(adapter.fetch, adapter.fetchJobs);
});
