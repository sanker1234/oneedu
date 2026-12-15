const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { escapeRegex, isHttpUrl, isYouTubeUrl, paginationOptions, slugify } = require('../utils/catalog');

const source = relativePath => readFileSync(resolve(__dirname, relativePath), 'utf8');

test('catalog helpers normalize slugs, require HTTP URLs, and clamp pagination', () => {
    assert.equal(slugify('CSE & AI / ML'), 'cse-ai-ml');
    assert.equal(isHttpUrl('https://catalog.example/course'), true);
    assert.equal(isHttpUrl('javascript:alert(1)'), false);
    assert.equal(isHttpUrl('not a url'), false);
    assert.equal(isYouTubeUrl('https://youtu.be/video-id'), true);
    assert.equal(isYouTubeUrl('https://youtube.com/watch?v=video-id'), true);
    assert.equal(isYouTubeUrl('https://example.test/video'), false);
    assert.equal(escapeRegex('C++ (test)'), 'C\\+\\+ \\(test\\)');
    assert.deepEqual(paginationOptions({ page: '-2', limit: '1000' }), { page: 1, limit: 100, skip: 0 });
});

test('every catalogue CRUD route is behind admin authorization and validates writes', () => {
    const routes = source('../routes/adminRoutes.js');
    const authPosition = routes.indexOf("router.use(protect);");
    const adminPosition = routes.indexOf("router.use(authorize('admin'));");
    assert.ok(authPosition >= 0 && adminPosition > authPosition);

    const collections = ['streams', 'substreams', 'roles', 'courses', 'certifications', 'jobs'];
    for (const collection of collections) {
        assert.match(routes, new RegExp(`router\\.get\\('/${collection}'`));
        assert.match(routes, new RegExp(`router\\.post\\('/${collection}'.*validate\\(adminSchemas\\.`));
        assert.match(routes, new RegExp(`router\\.put\\('/${collection}/:id'.*validate\\(adminSchemas\\.`));
        assert.match(routes, new RegExp(`router\\.delete\\('/${collection}/:id'`));
    }
});

test('catalogue deletion routes call soft-deactivation handlers, not record deletion', () => {
    const routes = source('../routes/adminRoutes.js');
    const controller = source('../utils/catalogMutationHandlers.js');
    const legacyController = source('../controllers/adminController.js');

    for (const entity of ['Stream', 'SubDomain', 'Role', 'Course', 'Certification', 'Job']) {
        assert.match(routes, new RegExp(`catalogue\\.deactivate${entity}`));
    }
    assert.match(controller, /entity\.isActive = false/);
    assert.doesNotMatch(controller, /findByIdAndDelete|deleteMany/);
    assert.doesNotMatch(legacyController, /Stream\.findByIdAndDelete|SubDomain\.findByIdAndDelete|Role\.findByIdAndDelete|Course\.findByIdAndDelete/);
});

test('specialization slugs are unique by parent branch rather than globally', () => {
    const model = source('../models/SubDomain.js');
    assert.match(model, /subDomainSchema\.index\(\{ stream: 1, slug: 1 \}, \{ unique: true \}\)/);
    assert.doesNotMatch(model, /slug:\s*\{[^}]*unique:\s*true/s);
});
