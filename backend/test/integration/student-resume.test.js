const assert = require('node:assert/strict');
const { test } = require('node:test');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createUser } = require('./factories');

const User = require('../../models/User');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const fullResume = () => ({
    personalInfo: {
        fullName: 'Ada Lovelace',
        email: 'ada@example.test',
        phone: '1234567890',
        address: 'London',
        linkedin: 'https://example.test/linkedin',
        github: 'https://example.test/github',
        website: 'https://example.test'
    },
    summary: 'Mathematician and writer',
    experience: [{
        company: 'Analytical Engines',
        position: 'Engineer',
        location: 'London',
        startDate: '1842',
        endDate: '1843',
        current: false,
        description: 'Worked on the analytical engine'
    }],
    education: [{
        institution: 'Home School',
        degree: 'Mathematics',
        field: 'Analysis',
        location: 'London',
        startDate: '1830',
        endDate: '1840',
        current: false,
        gpa: '4.0'
    }],
    skills: ['Mathematics', 'Logic'],
    certifications: [{
        name: 'Mathematics Certificate',
        issuer: 'Royal Society',
        date: '1843',
        url: 'https://example.test/certificate'
    }],
    projects: [{
        name: 'Difference Engine',
        description: 'Notes on the engine',
        technologies: ['Brass', 'Mathematics'],
        url: 'https://example.test/project',
        github: 'https://example.test/project-github'
    }],
    languages: [{ language: 'English', proficiency: 'Native' }]
});

const saveResume = (user, body) => api()
    .post('/api/user/resume')
    .set(authHeader(user))
    .send(body);

test('rejects resume reads and writes without a valid token', async () => {
    const missingRead = await api().get('/api/user/resume');
    assert.equal(missingRead.status, 401);
    assert.deepEqual(missingRead.body, genericAuthError);

    const missingWrite = await api().post('/api/user/resume').send({});
    assert.equal(missingWrite.status, 401);
    assert.deepEqual(missingWrite.body, genericAuthError);

    const malformedRead = await api()
        .get('/api/user/resume')
        .set('Authorization', 'Bearer not-a-real-token');
    assert.equal(malformedRead.status, 401);
    assert.deepEqual(malformedRead.body, genericAuthError);

    const malformedWrite = await api()
        .post('/api/user/resume')
        .set('Authorization', 'Bearer not-a-real-token')
        .send({});
    assert.equal(malformedWrite.status, 401);
    assert.deepEqual(malformedWrite.body, genericAuthError);
});

test('returns a normalized empty resume for a new student', async () => {
    const user = await createUser();

    const response = await api().get('/api/user/resume').set(authHeader(user));

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.deepEqual(response.body.data, {
        personalInfo: {
            fullName: '',
            email: '',
            phone: '',
            address: '',
            linkedin: '',
            github: '',
            website: ''
        },
        summary: '',
        experience: [],
        education: [],
        skills: [],
        certifications: [],
        projects: [],
        languages: []
    });
});

test('saves resume sections and persists them', async () => {
    const user = await createUser();
    const payload = fullResume();

    const response = await saveResume(user, payload);

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.summary, 'Mathematician and writer');
    assert.equal(response.body.data.personalInfo.fullName, 'Ada Lovelace');
    assert.equal(response.body.data.experience.length, 1);
    assert.equal(response.body.data.experience[0].company, 'Analytical Engines');
    assert.deepEqual(response.body.data.skills, ['Mathematics', 'Logic']);

    const stored = await User.findById(user._id);
    assert.equal(stored.resume.summary, 'Mathematician and writer');
    assert.equal(stored.resume.personalInfo.fullName, 'Ada Lovelace');
    assert.equal(stored.resume.experience[0].company, 'Analytical Engines');
    assert.deepEqual(stored.resume.skills, ['Mathematics', 'Logic']);

    const read = await api().get('/api/user/resume').set(authHeader(user));
    assert.equal(read.status, 200);
    assert.deepEqual(read.body.data, payload);
});

test('merges a partial update and preserves omitted sections', async () => {
    const user = await createUser();
    await saveResume(user, fullResume());

    const response = await saveResume(user, { summary: 'Updated summary' });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.summary, 'Updated summary');
    assert.equal(response.body.data.personalInfo.fullName, 'Ada Lovelace');
    assert.equal(response.body.data.experience.length, 1);
    assert.deepEqual(response.body.data.skills, ['Mathematics', 'Logic']);

    const read = await api().get('/api/user/resume').set(authHeader(user));
    assert.equal(read.body.data.summary, 'Updated summary');
    assert.equal(read.body.data.personalInfo.fullName, 'Ada Lovelace');
    assert.equal(read.body.data.experience[0].company, 'Analytical Engines');
    assert.deepEqual(read.body.data.skills, ['Mathematics', 'Logic']);
});

test('merges personal info fields and accepts the documented aliases', async () => {
    const user = await createUser();
    await saveResume(user, {
        personalInfo: {
            fullName: 'Ada Lovelace',
            email: 'ada@example.test',
            phone: '111'
        }
    });

    const response = await saveResume(user, {
        personalInfo: {
            phone: '222',
            name: 'Ada Byron',
            location: 'London'
        }
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.personalInfo.fullName, 'Ada Byron');
    assert.equal(response.body.data.personalInfo.email, 'ada@example.test');
    assert.equal(response.body.data.personalInfo.phone, '222');
    assert.equal(response.body.data.personalInfo.address, 'London');
});

test('rejects invalid resume payloads without writing', async () => {
    const user = await createUser();

    const nonObject = await saveResume(user, []);
    assert.equal(nonObject.status, 400);
    assert.ok(nonObject.body.errors.some(message => /Resume must be an object/.test(message)));

    const badExperience = await saveResume(user, { experience: 'not-an-array' });
    assert.equal(badExperience.status, 400);
    assert.ok(badExperience.body.errors.some(message => /Experience must be an array/.test(message)));

    const badPersonalInfo = await saveResume(user, { personalInfo: 'not-an-object' });
    assert.equal(badPersonalInfo.status, 400);
    assert.ok(badPersonalInfo.body.errors.some(message => /Personal information must be an object/.test(message)));

    const badSkills = await saveResume(user, { skills: 'not-an-array' });
    assert.equal(badSkills.status, 400);
    assert.ok(badSkills.body.errors.some(message => /Skills must be an array/.test(message)));

    const stored = await User.findById(user._id);
    assert.equal(stored.resume?.summary, undefined);
    assert.deepEqual(stored.resume?.experience ?? [], []);
    assert.deepEqual(stored.resume?.skills ?? [], []);
});

test('saves a resume after valid skill progress updates', async () => {
    const user = await createUser();
    const auth = authHeader(user);

    for (const level of ['Beginner', 'Intermediate', 'Advanced']) {
        const skillResponse = await api()
            .post('/api/user/skill-progress')
            .set(auth)
            .send({ skill: `Skill ${level}`, level });
        assert.equal(skillResponse.status, 200);
    }

    const response = await saveResume(user, { summary: 'Resume after valid skills' });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.summary, 'Resume after valid skills');

    const stored = await User.findById(user._id);
    assert.equal(stored.resume.summary, 'Resume after valid skills');
    assert.deepEqual(
        stored.skillProgress.map(item => item.level),
        ['Beginner', 'Intermediate', 'Advanced']
    );
});

test("keeps each student's resume private", async () => {
    const firstStudent = await createUser();
    const secondStudent = await createUser();

    await saveResume(firstStudent, { summary: 'First student summary' });
    await saveResume(secondStudent, { summary: 'Second student summary' });

    const firstRead = await api().get('/api/user/resume').set(authHeader(firstStudent));
    const secondRead = await api().get('/api/user/resume').set(authHeader(secondStudent));

    assert.equal(firstRead.status, 200);
    assert.equal(firstRead.body.data.summary, 'First student summary');
    assert.equal(secondRead.status, 200);
    assert.equal(secondRead.body.data.summary, 'Second student summary');

    const storedFirst = await User.findById(firstStudent._id);
    const storedSecond = await User.findById(secondStudent._id);
    assert.equal(storedFirst.resume.summary, 'First student summary');
    assert.equal(storedSecond.resume.summary, 'Second student summary');
});
