const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');

const formModel = import(
    pathToFileURL(resolve(__dirname, '../../frontend/src/pages/catalogueFormModel.js')).href
);

test('editing a specialization without touching skills preserves the stored skills', async () => {
    const { makePayload, toForm } = await formModel;
    const record = {
        _id: 'subdomain-1',
        name: 'Data Science',
        description: 'Original description',
        stream: { _id: 'stream-1', name: 'Computer Science' },
        skills: ['Python', 'SQL', 'Statistics']
    };

    const form = toForm('substreams', record);

    assert.equal(form.skillsText, 'Python, SQL, Statistics');
    assert.equal(form.stream, 'stream-1');

    const payload = makePayload('substreams', { ...form, description: 'Updated description' });

    assert.equal(payload.description, 'Updated description');
    assert.deepEqual(payload.skills, ['Python', 'SQL', 'Statistics']);
});

test('specialization payload falls back to stored skills when the text field is absent', async () => {
    const { makePayload } = await formModel;

    const payload = makePayload('substreams', {
        name: 'Cybersecurity',
        skills: ['Networking', 'Linux']
    });

    assert.deepEqual(payload.skills, ['Networking', 'Linux']);
});

test('clearing the specialization skills text intentionally removes all skills', async () => {
    const { makePayload, toForm } = await formModel;
    const form = toForm('substreams', {
        name: 'Cloud',
        stream: 'stream-1',
        skills: ['AWS', 'Docker']
    });

    const payload = makePayload('substreams', { ...form, skillsText: '' });

    assert.deepEqual(payload.skills, []);
});

test('course form exposes skills covered from the stored array or the primary skill', async () => {
    const { toForm } = await formModel;

    const withCovered = toForm('courses', {
        title: 'React Basics',
        skill: 'React',
        skillsCovered: ['React', 'JavaScript'],
        type: 'Free',
        provider: 'Example',
        link: 'https://example.test/course'
    });
    assert.equal(withCovered.skillsCoveredText, 'React, JavaScript');

    const withoutCovered = toForm('courses', {
        title: 'React Basics',
        skill: 'React',
        skillsCovered: [],
        type: 'Free',
        provider: 'Example',
        link: 'https://example.test/course'
    });
    assert.equal(withoutCovered.skillsCoveredText, 'React');
});

test('course primary skill is authoritative when the skills covered list is unchanged', async () => {
    const { makePayload, toForm } = await formModel;
    const form = toForm('courses', {
        title: 'Frontend Foundations',
        skill: 'React',
        skillsCovered: ['React', 'JavaScript'],
        type: 'Free',
        provider: 'Example',
        link: 'https://example.test/course'
    });

    const payload = makePayload('courses', { ...form, skill: 'Vue' });

    assert.equal(payload.skill, 'Vue');
    assert.deepEqual(payload.skillsCovered, ['React', 'JavaScript']);
});

test('changing skills covered updates the list without overwriting an explicit primary skill', async () => {
    const { makePayload, toForm } = await formModel;
    const form = toForm('courses', {
        title: 'Frontend Foundations',
        skill: 'React',
        skillsCovered: ['React', 'JavaScript'],
        type: 'Free',
        provider: 'Example',
        link: 'https://example.test/course'
    });

    const payload = makePayload('courses', {
        ...form,
        skill: 'TypeScript',
        skillsCoveredText: 'Svelte, Vite, CSS'
    });

    assert.equal(payload.skill, 'TypeScript');
    assert.deepEqual(payload.skillsCovered, ['Svelte', 'Vite', 'CSS']);
});

test('blank primary skill falls back to the first newly entered covered skill', async () => {
    const { makePayload, toForm } = await formModel;
    const form = toForm('courses', {
        title: 'Systems Programming',
        skill: 'C',
        skillsCovered: ['C', 'Make'],
        type: 'Free',
        provider: 'Example',
        link: 'https://example.test/course'
    });

    const payload = makePayload('courses', {
        ...form,
        skill: '   ',
        skillsCoveredText: 'Rust, Cargo'
    });

    assert.equal(payload.skill, 'Rust');
    assert.deepEqual(payload.skillsCovered, ['Rust', 'Cargo']);
});

test('clearing skills covered keeps an explicit primary skill and clears only the list', async () => {
    const { makePayload, toForm } = await formModel;
    const form = toForm('courses', {
        title: 'Database Design',
        skill: 'SQL',
        skillsCovered: ['SQL', 'Indexing'],
        type: 'Paid',
        amount: '49.99',
        provider: 'Example',
        link: 'https://example.test/course'
    });

    const payload = makePayload('courses', { ...form, skillsCoveredText: '' });

    assert.equal(payload.skill, 'SQL');
    assert.deepEqual(payload.skillsCovered, []);
    assert.equal(payload.amount, 49.99);
});
