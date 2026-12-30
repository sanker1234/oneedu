const { randomUUID } = require('node:crypto');
const User = require('../../models/User');
const Stream = require('../../models/Stream');
const SubDomain = require('../../models/SubDomain');
const Role = require('../../models/Role');
const Course = require('../../models/Course');
const Certification = require('../../models/Certification');
const Job = require('../../models/Job');

const uniqueName = prefix => `${prefix} ${randomUUID()}`;
const idOf = document => document?._id || document;

const createUser = (overrides = {}) => User.create({
    name: 'Test Student',
    email: `student-${randomUUID()}@example.test`,
    password: 'TestPass1',
    role: 'user',
    ...overrides
});

const createAdmin = (overrides = {}) => createUser({
    ...overrides,
    role: 'admin'
});

const createStream = (overrides = {}) => Stream.create({
    name: uniqueName('Engineering Stream'),
    description: 'Test engineering stream',
    ...overrides
});

const createSubDomain = (stream, overrides = {}) => SubDomain.create({
    name: uniqueName('Software Engineering'),
    stream: idOf(stream),
    ...overrides
});

const createRole = (subDomain, overrides = {}) => Role.create({
    title: uniqueName('Frontend Developer'),
    subDomain: idOf(subDomain),
    skills: ['JavaScript'],
    requiredSkills: [{ name: 'JavaScript', weight: 1, importance: 'high' }],
    ...overrides
});

const createCourse = (overrides = {}) => Course.create({
    title: uniqueName('React Course'),
    skill: 'React',
    provider: 'OneEdu Test Provider',
    type: 'Free',
    link: 'https://example.test/course',
    ...overrides
});

const createCertification = (subDomain, overrides = {}) => Certification.create({
    name: uniqueName('Cloud Certification'),
    issuer: 'OneEdu Test Issuer',
    subDomain: idOf(subDomain),
    ...overrides
});

const createJob = (role, overrides = {}) => Job.create({
    title: uniqueName('Frontend Engineer'),
    company: 'OneEdu Test Company',
    role: idOf(role),
    requirements: ['JavaScript', 'React'],
    isActive: true,
    ...overrides
});

module.exports = {
    createAdmin,
    createCertification,
    createCourse,
    createJob,
    createRole,
    createStream,
    createSubDomain,
    createUser
};
