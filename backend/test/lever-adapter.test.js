const test = require('node:test');
const assert = require('node:assert/strict');

const adapter = require('../adapters/lever');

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

function makePost(id, overrides = {}) {
  return {
    id: `lever-${id}`,
    text: `Lever Role ${id}`,
    categories: {
      location: 'New York, NY',
      team: 'Engineering',
      department: 'Product',
      commitment: 'Full-time',
      allLocations: ['New York, NY', 'Remote']
    },
    country: 'US',
    descriptionPlain: 'Build accessible products.',
    description: '<p>Build <strong>accessible</strong> products.</p><script>alert(1)</script>',
    descriptionBodyPlain: 'Build accessible products.',
    hostedUrl: `https://jobs.lever.co/acme/lever-${id}`,
    applyUrl: `https://jobs.lever.co/acme/lever-${id}/apply`,
    workplaceType: 'remote',
    salaryRange: {
      currency: 'USD',
      interval: 'per-year-salary',
      min: 100000,
      max: 150000
    },
    salaryDescriptionPlain: 'Competitive salary',
    createdAt: '2026-01-02T03:04:05Z',
    additionalPlain: 'Benefits info',
    lists: [
      { text: 'Requirements', content: '<ul><li>JavaScript</li><li>React</li></ul>' }
    ],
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

test('A: valid site listing is normalized into a job payload', async () => {
  const calls = installFetch(() => jsonResponse([makePost(101)]));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.equal(calls.length, 1);
  const requested = new URL(calls[0].url);
  assert.equal(requested.origin, 'https://api.lever.co');
  assert.equal(requested.hostname, 'api.lever.co');
  assert.equal(requested.pathname, '/v0/postings/acme');
  assert.equal(requested.searchParams.get('mode'), 'json');
  assert.deepEqual([...requested.searchParams.keys()], ['mode']);
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.headers.Accept, 'application/json');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[0].options.headers.authorization, undefined);
  assert.equal(calls[0].options.headers['X-Api-Key'], undefined);
  assert.equal(calls[0].options.body, undefined);

  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.contentType, 'job');
  assert.equal(record.externalId, 'lever-101');
  assert.equal(record.title, 'Lever Role 101');
  assert.equal(record.provider, 'Lever');
  assert.equal(record.externalUrl, 'https://jobs.lever.co/acme/lever-101');
  assert.equal(record.canonicalUrl, record.externalUrl);
  assert.equal(record.description, 'Build accessible products.');
  assert.ok(record.publishedDate instanceof Date);
  assert.equal(record.publishedDate.toISOString(), '2026-01-02T03:04:05.000Z');
  assert.ok(record.lastCheckedDate instanceof Date);
  assert.deepEqual(record.skills, []);

  assert.equal(record.metadata.provider, 'lever');
  assert.equal(record.metadata.providerId, 'lever');
  assert.equal(record.metadata.site, 'acme');
  assert.equal(record.metadata.companyName, null);
  assert.equal(record.metadata.location, 'New York, NY');
  assert.equal(record.metadata.geo, 'New York, NY');
  assert.deepEqual(record.metadata.locations, ['New York, NY', 'Remote']);
  assert.equal(record.metadata.department, 'Product');
  assert.equal(record.metadata.team, 'Engineering');
  assert.equal(record.metadata.commitment, 'Full-time');
  assert.deepEqual(record.metadata.employmentType, ['Full-time']);
  assert.equal(record.metadata.workplaceType, 'remote');
  assert.equal(record.metadata.country, 'US');
  assert.equal(record.metadata.salaryRaw, '100000-150000 USD per-year-salary');
  assert.equal(record.metadata.salaryMin, 100000);
  assert.equal(record.metadata.salaryMax, 150000);
  assert.equal(record.metadata.salaryCurrency, 'USD');
  assert.equal(record.metadata.salaryInterval, 'per-year-salary');
  assert.equal(record.metadata.salaryPeriod, 'per-year-salary');
  assert.equal(record.metadata.salaryDescription, 'Competitive salary');
  assert.equal(record.metadata.applicationUrl, 'https://jobs.lever.co/acme/lever-101/apply');
  assert.equal(record.metadata.createdAt, '2026-01-02T03:04:05.000Z');
  assert.equal(record.metadata.additionalDescription, 'Benefits info');
  assert.equal(record.metadata.providerLists.length, 1);
  assert.equal(record.metadata.providerLists[0].title, 'Requirements');
  assert.match(record.metadata.providerLists[0].content, /JavaScript/);
  assert.match(record.metadata.providerLists[0].content, /React/);
  assert.equal(record.metadata.providerLists[0].content.includes('<'), false);
  assert.ok(record.metadata.fetchedAt);
  assert.equal(Number.isNaN(Date.parse(record.metadata.fetchedAt)), false);
});

test('A: fields not supplied by Lever are never invented', async () => {
  installFetch(() => jsonResponse([{
    id: 'minimal-1',
    text: 'Minimal Role',
    hostedUrl: 'https://jobs.lever.co/acme/minimal-1'
  }]));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.equal(records.length, 1);
  const record = records[0];
  assert.equal(record.description, null);
  assert.equal(record.publishedDate, null);
  assert.deepEqual(record.skills, []);
  assert.equal(record.metadata.companyName, null);
  assert.equal(record.metadata.location, null);
  assert.equal(record.metadata.geo, null);
  assert.deepEqual(record.metadata.locations, []);
  assert.equal(record.metadata.department, null);
  assert.equal(record.metadata.team, null);
  assert.equal(record.metadata.commitment, null);
  assert.deepEqual(record.metadata.employmentType, []);
  assert.equal(record.metadata.workplaceType, null);
  assert.equal(record.metadata.country, null);
  assert.equal(record.metadata.salaryRaw, null);
  assert.equal(record.metadata.salaryMin, null);
  assert.equal(record.metadata.salaryMax, null);
  assert.equal(record.metadata.salaryCurrency, null);
  assert.equal(record.metadata.salaryInterval, null);
  assert.equal(record.metadata.salaryPeriod, null);
  assert.equal(record.metadata.salaryDescription, null);
  assert.equal(record.metadata.applicationUrl, null);
  assert.equal(record.metadata.createdAt, null);
  assert.equal(record.metadata.additionalDescription, null);
  assert.deepEqual(record.metadata.providerLists, []);
  assert.equal('employmentTypeRaw' in record.metadata, false);
  assert.equal('expiryDate' in record.metadata, false);
  assert.equal('skills' in record.metadata, false);
});

test('A: empty Lever site returns an empty array with one request', async () => {
  const calls = installFetch(() => jsonResponse([]));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.deepEqual(records, []);
  assert.equal(calls.length, 1);
});

test('A: missing or blank site is rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const config of [{}, { provider: 'lever' }, { site: '' }, { site: '   ' }, { site: null }]) {
    await assert.rejects(
      () => adapter.fetchJobs(config),
      err => err.code === 'INVALID_CONFIG' && /not configured/i.test(err.message)
    );
    assert.throws(
      () => adapter.buildUrl(config),
      err => err.code === 'INVALID_CONFIG'
    );
  }
  assert.equal(calls.length, 0);
});

test('A: invalid site identifiers are rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  const invalidSites = [
    '../other',
    'acme/postings',
    'acme.evil',
    'acme?mode=json',
    'acme#frag',
    'acme%2Fother',
    'https://evil.example.test',
    'acme site',
    '-acme',
    '_acme',
    'a'.repeat(101),
    { bad: true }
  ];

  for (const site of invalidSites) {
    assert.throws(
      () => adapter.buildUrl({ provider: 'lever', site }),
      err => err.code === 'INVALID_CONFIG',
      `expected buildUrl rejection for ${JSON.stringify(site)}`
    );
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'lever', site }),
      err => err.code === 'INVALID_CONFIG',
      `expected fetchJobs rejection for ${JSON.stringify(site)}`
    );
  }
  assert.equal(calls.length, 0);
});

test('A: malformed configuration and unsupported providers are rejected', async () => {
  const calls = installFetch(() => jsonResponse([]));

  assert.throws(
    () => adapter.buildUrl(null),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => adapter.buildUrl([]),
    err => err.code === 'INVALID_CONFIG'
  );
  await assert.rejects(
    () => adapter.fetchJobs(null),
    err => err.code === 'INVALID_CONFIG'
  );
  await assert.rejects(
    () => adapter.fetchJobs([]),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.throws(
    () => adapter.buildUrl({ provider: 'greenhouse', site: 'acme' }),
    err => err.code === 'INVALID_CONFIG'
  );
  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'jobicy', site: 'acme' }),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.equal(calls.length, 0);
});

test('A: valid site characters and fixed endpoint URL are supported', () => {
  assert.equal(
    adapter.buildUrl({ provider: 'lever', site: 'acme_corp-2' }),
    'https://api.lever.co/v0/postings/acme_corp-2?mode=json'
  );
  assert.equal(
    adapter.buildUrl({
      provider: 'lever',
      site: 'acme',
      url: 'https://evil.example.test/api',
      apiUrl: 'http://127.0.0.1:8080',
      endpoint: 'https://evil.example.test/postings'
    }),
    'https://api.lever.co/v0/postings/acme?mode=json'
  );
});

test('A: malformed response structures and invalid JSON are rejected', async () => {
  for (const body of [null, {}, { postings: [] }, 'not-an-array', 42, true]) {
    installFetch(() => jsonResponse(body));
    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
      err => err.code === 'MALFORMED_RESPONSE'
    );
  }

  installFetch(() => jsonResponse('[{"id":'));
  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
    err => err.code === 'MALFORMED_RESPONSE'
  );

  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => {
      throw new Error('body read failed');
    }
  }));
  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
    err => err.code === 'MALFORMED_RESPONSE'
  );

  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => {
      throw new SyntaxError('Unexpected token');
    }
  }));
  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
    err => err.code === 'MALFORMED_RESPONSE'
  );
});

// ---------------------------------------------------------------------------
// B. Normalization
// ---------------------------------------------------------------------------

test('B: missing or invalid provider IDs are skipped', async () => {
  const posts = [
    makePost(1, { id: undefined }),
    makePost(2, { id: '' }),
    makePost(3, { id: '   ' }),
    makePost(4, { id: '../bad' }),
    makePost(5, { id: 'bad id' }),
    makePost(6, { id: 'x'.repeat(201) }),
    makePost(7, { id: 0 }),
    makePost(8, { id: -1 }),
    makePost(9)
  ];
  installFetch(() => jsonResponse(posts));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.equal(records.length, 1);
  assert.equal(records[0].externalId, 'lever-9');
});

test('B: missing or blank titles and markup-only titles are skipped', async () => {
  const posts = [
    makePost(1, { text: undefined }),
    makePost(2, { text: '' }),
    makePost(3, { text: '   ' }),
    makePost(4, { text: '<script>alert(1)</script>' }),
    makePost(5, { text: 'Valid Title' })
  ];
  installFetch(() => jsonResponse(posts));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.equal(records.length, 1);
  assert.equal(records[0].title, 'Valid Title');
});

test('B: invalid hosted listing URLs are skipped', async () => {
  const invalidUrls = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://jobs.lever.co/acme/1',
    'https://user:pass@jobs.lever.co/acme/1',
    'http://localhost/jobs/1',
    'http://127.0.0.1/jobs/1',
    'http://10.0.0.1/jobs/1',
    'http://169.254.169.254/latest/meta-data',
    'http://192.168.1.1/jobs/1',
    'http://[::1]/jobs/1',
    'http://service.local/jobs/1',
    'not a url',
    '',
    `https://jobs.lever.co/${'a'.repeat(2100)}`
  ];
  const posts = invalidUrls.map((hostedUrl, index) => makePost(1000 + index, { hostedUrl }));
  posts.push(makePost(2000, { hostedUrl: 'https://jobs.lever.co/acme/valid' }));
  installFetch(() => jsonResponse(posts));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.equal(records.length, 1);
  assert.equal(records[0].externalId, 'lever-2000');
  assert.equal(records[0].externalUrl, 'https://jobs.lever.co/acme/valid');
});

test('B: invalid application URLs are dropped while the posting is preserved', () => {
  const invalidApplyUrls = [
    'javascript:alert(1)',
    'file:///etc/passwd',
    'https://user:pass@jobs.lever.co/acme/1/apply',
    'http://127.0.0.1/apply',
    'http://169.254.169.254/apply',
    'not a url',
    `https://jobs.lever.co/${'a'.repeat(2100)}`
  ];

  for (const [index, applyUrl] of invalidApplyUrls.entries()) {
    const record = adapter.normalizeJob(makePost(3000 + index, { applyUrl }), {
      site: 'acme'
    });
    assert.ok(record, `posting should be preserved for ${applyUrl}`);
    assert.equal(record.metadata.applicationUrl, null);
  }

  const valid = adapter.normalizeJob(makePost(3100, {
    applyUrl: 'https://jobs.lever.co/acme/lever-3100/apply'
  }), { site: 'acme' });
  assert.equal(valid.metadata.applicationUrl, 'https://jobs.lever.co/acme/lever-3100/apply');
});

test('B: provider HTML descriptions are sanitized into bounded plain text', () => {
  const xssPayloads = [
    '<script>alert(1)</script><p>Legit description</p>',
    '<img src=x onerror=alert(1)>Legit description',
    '<iframe src="javascript:alert(1)"></iframe>Legit description',
    '&lt;script&gt;alert(1)&lt;/script&gt;Legit description',
    '<svg onload="alert(1)"></svg>Legit description',
    '<!-- hidden --><style>body{display:none}</style><p>Legit description</p>'
  ];

  for (const [index, html] of xssPayloads.entries()) {
    const record = adapter.normalizeJob(makePost(4000 + index, {
      descriptionPlain: undefined,
      description: html
    }), { site: 'acme' });
    assert.ok(record);
    assert.match(record.description, /Legit description/);
    assert.doesNotMatch(record.description, /<script|alert|onerror|onload|iframe|javascript:|display:none|hidden/i);
    assert.doesNotMatch(record.description, /<[^>]+>/);
  }

  const plain = adapter.normalizeJob(makePost(4100, {
    descriptionPlain: 'Plain <b>text</b> only',
    description: '<p>Different HTML</p>'
  }), { site: 'acme' });
  assert.equal(plain.description, 'Plain text only');
});

test('B: description falls back through documented Lever fields', () => {
  const fromDescription = adapter.normalizeJob(makePost(4200, {
    descriptionPlain: undefined,
    description: '<p>HTML description only</p>'
  }), { site: 'acme' });
  assert.equal(fromDescription.description, 'HTML description only');

  const fromBody = adapter.normalizeJob(makePost(4201, {
    descriptionPlain: undefined,
    description: undefined,
    descriptionBodyPlain: 'Body plain only'
  }), { site: 'acme' });
  assert.equal(fromBody.description, 'Body plain only');

  const fromAdditional = adapter.normalizeJob(makePost(4202, {
    descriptionPlain: undefined,
    description: undefined,
    descriptionBodyPlain: undefined,
    additionalPlain: 'Additional only'
  }), { site: 'acme' });
  assert.equal(fromAdditional.description, 'Additional only');
  assert.equal(fromAdditional.metadata.additionalDescription, 'Additional only');
});

test('B: categories, locations, department, team and commitment map explicitly', () => {
  const record = adapter.normalizeJob(makePost(5000, {
    categories: {
      location: '  New   York, NY  ',
      team: 'Engineering',
      department: 'Product',
      commitment: 'Full-time',
      allLocations: ['New York, NY', 'new york, ny', 'Remote', '', null, 'London', { bad: true }]
    }
  }), { site: 'acme' });

  assert.equal(record.metadata.location, 'New York, NY');
  assert.equal(record.metadata.geo, 'New York, NY');
  assert.deepEqual(record.metadata.locations, ['New York, NY', 'Remote', 'London']);
  assert.equal(record.metadata.team, 'Engineering');
  assert.equal(record.metadata.department, 'Product');
  assert.equal(record.metadata.commitment, 'Full-time');
  assert.deepEqual(record.metadata.employmentType, ['Full-time']);
  assert.deepEqual(record.skills, []);

  const fallback = adapter.normalizeJob(makePost(5001, {
    categories: {
      allLocations: ['Austin, TX', 'Remote'],
      commitment: 'Intern'
    }
  }), { site: 'acme' });
  assert.equal(fallback.metadata.location, 'Austin, TX');
  assert.equal(fallback.metadata.department, null);
  assert.equal(fallback.metadata.team, null);
  assert.deepEqual(fallback.metadata.employmentType, ['Intern']);
});

test('B: malformed categories and non-array locations are handled safely', () => {
  for (const categories of [null, undefined, 'bad', 42, [], { allLocations: 'bad' }]) {
    const record = adapter.normalizeJob(makePost(5100, { categories }), { site: 'acme' });
    assert.ok(record);
    assert.equal(record.metadata.location, null);
    assert.deepEqual(record.metadata.locations, []);
    assert.equal(record.metadata.department, null);
    assert.equal(record.metadata.team, null);
    assert.equal(record.metadata.commitment, null);
    assert.deepEqual(record.metadata.employmentType, []);
  }
});

test('B: salary is mapped only when explicitly supplied and valid', () => {
  const full = adapter.normalizeJob(makePost(6000), { site: 'acme' });
  assert.equal(full.metadata.salaryRaw, '100000-150000 USD per-year-salary');
  assert.equal(full.metadata.salaryMin, 100000);
  assert.equal(full.metadata.salaryMax, 150000);
  assert.equal(full.metadata.salaryCurrency, 'USD');

  const partial = adapter.normalizeJob(makePost(6001, {
    salaryRange: { min: '90000', currency: 'eur', interval: 'per-month' },
    salaryDescriptionPlain: undefined,
    salaryDescription: '<p>Salary text</p>'
  }), { site: 'acme' });
  assert.equal(partial.metadata.salaryRaw, '90000 EUR per-month');
  assert.equal(partial.metadata.salaryMin, 90000);
  assert.equal(partial.metadata.salaryMax, null);
  assert.equal(partial.metadata.salaryCurrency, 'EUR');
  assert.equal(partial.metadata.salaryInterval, 'per-month');
  assert.equal(partial.metadata.salaryDescription, 'Salary text');

  const invalid = adapter.normalizeJob(makePost(6002, {
    salaryRange: { min: -1, max: 'abc', currency: 'US', interval: { bad: true } },
    salaryDescription: '<script>alert(1)</script>',
    salaryDescriptionPlain: undefined
  }), { site: 'acme' });
  assert.equal(invalid.metadata.salaryRaw, null);
  assert.equal(invalid.metadata.salaryMin, null);
  assert.equal(invalid.metadata.salaryMax, null);
  assert.equal(invalid.metadata.salaryCurrency, null);
  assert.equal(invalid.metadata.salaryInterval, null);
  assert.equal(invalid.metadata.salaryDescription, null);

  for (const salaryRange of [null, undefined, 'bad', [], {}, 42]) {
    const record = adapter.normalizeJob(makePost(6003, {
      salaryRange,
      salaryDescriptionPlain: undefined,
      salaryDescription: undefined
    }), { site: 'acme' });
    assert.equal(record.metadata.salaryRaw, null);
    assert.equal(record.metadata.salaryMin, null);
    assert.equal(record.metadata.salaryMax, null);
    assert.equal(record.metadata.salaryCurrency, null);
    assert.equal(record.metadata.salaryInterval, null);
  }
});

test('B: publication date maps only from valid createdAt values', () => {
  const iso = adapter.normalizeJob(makePost(7000, {
    createdAt: '2026-03-04T05:06:07Z'
  }), { site: 'acme' });
  assert.ok(iso.publishedDate instanceof Date);
  assert.equal(iso.publishedDate.toISOString(), '2026-03-04T05:06:07.000Z');
  assert.equal(iso.metadata.createdAt, '2026-03-04T05:06:07.000Z');

  const epoch = adapter.normalizeJob(makePost(7001, {
    createdAt: Date.parse('2026-04-05T06:07:08Z')
  }), { site: 'acme' });
  assert.equal(epoch.publishedDate.toISOString(), '2026-04-05T06:07:08.000Z');

  for (const createdAt of [undefined, null, '', 'not-a-date', NaN, Infinity, {}]) {
    const record = adapter.normalizeJob(makePost(7002, { createdAt }), { site: 'acme' });
    assert.equal(record.publishedDate, null);
    assert.equal(record.metadata.createdAt, null);
  }
});

test('B: oversized provider fields and metadata are bounded', () => {
  const record = adapter.normalizeJob(makePost(8000, {
    text: 'T'.repeat(500),
    descriptionPlain: `${'D'.repeat(5000)}`,
    categories: {
      location: 'L'.repeat(500),
      department: 'P'.repeat(500),
      team: 'E'.repeat(500),
      commitment: 'C'.repeat(500),
      allLocations: Array.from({ length: 40 }, (_, index) => `Location ${index}`)
    },
    salaryDescriptionPlain: 'S'.repeat(3000),
    additionalPlain: 'A'.repeat(5000),
    providerLists: 'ignored',
    lists: Array.from({ length: 20 }, (_, index) => ({
      text: `List title ${index}`,
      content: `<p>${'X'.repeat(2000)}</p>`
    }))
  }), { site: 'acme' });

  assert.equal(record.title.length, 200);
  assert.equal(record.description.length, 2000);
  assert.equal(record.metadata.location.length, 300);
  assert.equal(record.metadata.department.length, 200);
  assert.equal(record.metadata.team.length, 200);
  assert.equal(record.metadata.commitment.length, 100);
  assert.equal(record.metadata.locations.length, 20);
  assert.equal(record.metadata.salaryDescription.length, 1000);
  assert.equal(record.metadata.additionalDescription.length, 2000);
  assert.equal(record.metadata.providerLists.length, 10);
  assert.equal(record.metadata.providerLists[0].title.length <= 120, true);
  assert.equal(record.metadata.providerLists[0].content.length, 500);
});

test('B: malformed provider lists are ignored safely', () => {
  for (const lists of [null, undefined, 'bad', 42, {}, [null, 'x', 42, []]]) {
    const record = adapter.normalizeJob(makePost(8100, { lists }), { site: 'acme' });
    assert.deepEqual(record.metadata.providerLists, []);
  }
});

test('B: normalizeJobs skips invalid postings and deduplicates provider IDs', () => {
  const records = adapter.normalizeJobs([
    makePost(9000, { text: 'First Title' }),
    makePost(9000, { text: 'Duplicate Title' }),
    makePost(9001, { text: '' }),
    makePost(9002, { text: 'Second Title' })
  ], { site: 'acme' });

  assert.deepEqual(records.map(record => record.externalId), ['lever-9000', 'lever-9002']);
  assert.equal(records[0].title, 'First Title');
  assert.deepEqual(adapter.normalizeJobs(null), []);
});

test('B: normalizeJob accepts a provider name string option', () => {
  const record = adapter.normalizeJob(makePost(9100), 'Lever Acme');
  assert.equal(record.provider, 'Lever Acme');
  assert.equal(record.metadata.site, null);
});

// ---------------------------------------------------------------------------
// C. Limits and bounded processing
// ---------------------------------------------------------------------------

test('C: context limitPerSync bounds processed records and overrides config limits', async () => {
  const calls = installFetch(() => jsonResponse([
    makePost(1),
    makePost(2),
    makePost(3),
    makePost(4),
    makePost(5)
  ]));

  const records = await adapter.fetchJobs(
    { provider: 'lever', site: 'acme', limit: 4, limitPerSync: 3 },
    { limitPerSync: 2 }
  );

  assert.equal(calls.length, 1);
  assert.deepEqual(records.map(record => record.externalId), ['lever-1', 'lever-2']);
});

test('C: config limitPerSync and limit are used when context override is absent', async () => {
  installFetch(() => jsonResponse([makePost(1), makePost(2), makePost(3), makePost(4)]));
  const fromConfigLimit = await adapter.fetchJobs({
    provider: 'lever',
    site: 'acme',
    limitPerSync: 3
  });
  assert.deepEqual(fromConfigLimit.map(record => record.externalId), ['lever-1', 'lever-2', 'lever-3']);

  installFetch(() => jsonResponse([makePost(1), makePost(2), makePost(3), makePost(4)]));
  const fromConfigLimitOnly = await adapter.fetchJobs({
    provider: 'lever',
    site: 'acme',
    limit: 1
  });
  assert.deepEqual(fromConfigLimitOnly.map(record => record.externalId), ['lever-1']);
});

test('C: limit is capped at MAX_LIMIT to prevent unbounded processing', async () => {
  const posts = Array.from({ length: adapter.MAX_LIMIT + 25 }, (_, index) => makePost(index + 1));
  installFetch(() => jsonResponse(posts));

  const records = await adapter.fetchJobs(
    { provider: 'lever', site: 'acme' },
    { limitPerSync: 1000 }
  );

  assert.equal(records.length, adapter.MAX_LIMIT);
  assert.equal(records[0].externalId, 'lever-1');
  assert.equal(records[records.length - 1].externalId, `lever-${adapter.MAX_LIMIT}`);
});

test('C: invalid limits are rejected before any request', async () => {
  const calls = installFetch(() => {
    throw new Error('network should not be called');
  });

  for (const badLimit of [0, -1, 1.5, 'abc', {}]) {
    await assert.rejects(
      () => adapter.fetchJobs(
        { provider: 'lever', site: 'acme' },
        { limitPerSync: badLimit }
      ),
      err => err.code === 'INVALID_CONFIG'
    );
  }

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme', limit: 0 }),
    err => err.code === 'INVALID_CONFIG'
  );
  assert.equal(calls.length, 0);
});

test('C: duplicate provider IDs in one response produce one record and keep the first', async () => {
  installFetch(() => jsonResponse([
    makePost(7001, { text: 'First Occurrence' }),
    makePost(7001, { text: 'Second Occurrence' }),
    makePost(7002, { text: 'Other Role' })
  ]));

  const records = await adapter.fetchJobs({ provider: 'lever', site: 'acme' });

  assert.deepEqual(records.map(record => record.externalId), ['lever-7001', 'lever-7002']);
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
      return '[]';
    }
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(textCalled, false);
});

test('C: oversized response body without Content-Length is rejected', async () => {
  const huge = `[{"id":"1","text":"x","padding":"${'x'.repeat(adapter.MAX_RESPONSE_BYTES + 10)}"}]`;
  installFetch(() => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    text: async () => huge
  }));

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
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
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
    err => err.code === 'RESPONSE_TOO_LARGE'
  );
  assert.equal(cancelled, true);
  assert.equal(reads > 1, true);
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
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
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
    () => adapter.fetchJobs({ provider: 'lever', site: 'missing-site' }),
    err => err.code === 'HTTP_ERROR' && err.status === 404 && /not found/i.test(err.message)
  );
  assert.equal(calls.length, 1);
});

test('D: HTTP 5xx is surfaced as an HTTP error without retries', async () => {
  for (const status of [500, 502, 503]) {
    const calls = installFetch(() => jsonResponse('<html>server error</html>', status));

    await assert.rejects(
      () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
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
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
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
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme', timeoutMs: 100 }),
    err => err.code === 'TIMEOUT'
  );
});

test('D: network failure is wrapped with NETWORK_ERROR', async () => {
  installFetch(() => {
    throw new Error('socket hang up');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
    err => err.code === 'NETWORK_ERROR' && /socket hang up/.test(err.message)
  );
});

test('D: redirect responses are rejected because redirect is set to error', async () => {
  const calls = installFetch((url, options) => {
    assert.equal(options.redirect, 'error');
    throw new TypeError('unexpected redirect');
  });

  await assert.rejects(
    () => adapter.fetchJobs({ provider: 'lever', site: 'acme' }),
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
});

test('E: listing and application URL validation rejects unsafe URLs and internal hosts', () => {
  const unsafe = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://jobs.lever.co/acme/1',
    'https://user:pass@jobs.lever.co/acme/1',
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
    `https://jobs.lever.co/${'a'.repeat(2100)}`
  ];

  for (const value of unsafe) {
    assert.equal(adapter.validateListingUrl(value), null, `expected listing rejection for ${value}`);
    assert.equal(adapter.validateApplicationUrl(value), null, `expected apply rejection for ${value}`);
  }

  assert.equal(
    adapter.validateListingUrl('https://jobs.lever.co/acme/uuid'),
    'https://jobs.lever.co/acme/uuid'
  );
  assert.equal(
    adapter.validateApplicationUrl('https://jobs.lever.co/acme/uuid/apply'),
    'https://jobs.lever.co/acme/uuid/apply'
  );
});

test('E: non-official Lever API URLs and query parameters are rejected', async () => {
  const calls = installFetch(() => jsonResponse([]));

  const rejectedUrls = [
    'https://evil.example.test/v0/postings/acme?mode=json',
    'http://api.lever.co/v0/postings/acme?mode=json',
    'https://api.lever.co.evil.example.test/v0/postings/acme?mode=json',
    'https://api.eu.lever.co/v0/postings/acme?mode=json',
    'https://api.lever.co/v0/postings/acme',
    'https://api.lever.co/v0/postings/acme?mode=html',
    'https://api.lever.co/v0/postings/acme?mode=iframe',
    'https://api.lever.co/v0/postings/acme?mode=json&mode=json',
    'https://api.lever.co/v0/postings/acme?mode=json&limit=10',
    'https://api.lever.co/v0/postings/acme?mode=json&skip=0',
    'https://api.lever.co/v0/postings/acme/extra?mode=json',
    'https://api.lever.co/v0/postings/../jobs?mode=json',
    'https://user:pass@api.lever.co/v0/postings/acme?mode=json',
    'https://api.lever.co:444/v0/postings/acme?mode=json',
    'not a url'
  ];

  for (const url of rejectedUrls) {
    assert.throws(() => adapter.validateRequestUrl(url), err => err.code === 'INVALID_URL', url);
    await assert.rejects(() => adapter.apiFetch(url), err => err.code === 'INVALID_URL', url);
  }
  assert.equal(calls.length, 0);
});

test('E: adapter never sends credentials or accepts secret config keys as request data', async () => {
  const calls = installFetch(() => jsonResponse([makePost(1)]));

  await adapter.fetchJobs({
    provider: 'lever',
    site: 'acme',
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
});

test('E: syncLever returns a compatible sync summary', async () => {
  installFetch(() => jsonResponse([makePost(1), makePost(2)]));

  const result = await adapter.syncLever({ provider: 'lever', site: 'acme' });

  assert.equal(result.success, true);
  assert.equal(result.imported, 2);
  assert.equal(result.records.length, 2);
});
