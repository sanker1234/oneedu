const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('node:test');
const jobMatchingService = require('../services/jobMatchingService');
const {
    calculateApplicationAnalytics,
    escapeSearchTerm,
    mergeResume,
    normalizeCourseCertifications,
    normalizeJob,
    normalizeResume,
    parseStreamSelection
} = require('../utils/dataContracts');

const frontendModule = relativePath => import(pathToFileURL(resolve(__dirname, relativePath)).href);

test('stream IDs normalize from stored IDs and populated stream objects, including clearing', async () => {
    const { getStreamId, normalizeUser } = await frontendModule('../../frontend/src/context/userNormalization.js');
    const streamId = '66e000000000000000000001';

    assert.equal(getStreamId(streamId), streamId);
    assert.equal(getStreamId({ _id: streamId, name: 'Computer Science' }), streamId);
    assert.equal(normalizeUser({ _id: 'user-id', stream: { _id: streamId } }).stream, streamId);
    assert.equal(normalizeUser({ _id: 'user-id', stream: null }).stream, null);
    assert.deepEqual(parseStreamSelection({ stream: streamId }), { valid: true, stream: streamId });
    assert.deepEqual(parseStreamSelection({ stream: null }), { valid: true, stream: null });
    assert.deepEqual(parseStreamSelection({}), { valid: false, stream: null });
});

test('resume normalization maps legacy form aliases into the stored schema shape', () => {
    const resume = normalizeResume({
        personalInfo: { name: 'Ada Student', location: 'London', email: 'ada@example.com' },
        experience: [{ title: 'Engineer', company: 'Example Co', description: 'Built systems' }],
        education: [{ degree: 'BSc', institution: 'Example University', graduationDate: '2025' }],
        skills: ['JavaScript']
    });

    assert.equal(resume.personalInfo.fullName, 'Ada Student');
    assert.equal(resume.personalInfo.address, 'London');
    assert.equal(resume.experience[0].position, 'Engineer');
    assert.equal(resume.education[0].endDate, '2025');
    assert.deepEqual(resume.skills, ['JavaScript']);
});

test('resume updates preserve omitted stored sections and accept legacy aliases', () => {
    const merged = mergeResume({
        personalInfo: { fullName: 'Existing Name', email: 'old@example.com' },
        summary: 'Existing summary',
        skills: ['Existing Skill']
    }, {
        personalInfo: { name: 'Updated Name' }
    });

    assert.equal(merged.personalInfo.fullName, 'Updated Name');
    assert.equal(merged.personalInfo.email, 'old@example.com');
    assert.equal(merged.summary, 'Existing summary');
    assert.deepEqual(merged.skills, ['Existing Skill']);
});

test('job scoring always returns a breakdown and does not infer missing requirements', () => {
    const unavailable = jobMatchingService.calculateMatchScore(['JavaScript'], undefined);
    assert.deepEqual(unavailable, {
        score: null,
        isScorable: false,
        matchingSkills: [],
        missingSkills: [],
        totalRequirements: 0,
        matchedCount: 0
    });

    const scored = jobMatchingService.calculateMatchScore(['JS'], ['JavaScript', 'Java', 'JavaScript']);
    assert.equal(scored.score, 50);
    assert.equal(scored.isScorable, true);
    assert.deepEqual(scored.matchingSkills, ['javascript']);
    assert.deepEqual(scored.missingSkills, ['java']);

    const recommendations = jobMatchingService.getJobRecommendations(['JS'], [
        { _id: 'legacy', requirements: [] },
        { _id: 'scored', requirements: ['JavaScript'] }
    ]);
    assert.equal(recommendations[0].match.score, 100);
    assert.equal(recommendations[1].match.isScorable, false);
});

test('job response normalizes legacy salary and keeps absent requirements empty', () => {
    const job = normalizeJob({ _id: 'job-id', salary: 'Range unavailable in old schema' });
    assert.equal(job.salaryRange, 'Range unavailable in old schema');
    assert.deepEqual(job.requirements, []);
    assert.equal(job.isActive, true);
    assert.equal(normalizeJob(null), null);
});

test('application analytics map stored and legacy status names consistently', () => {
    const analytics = calculateApplicationAnalytics([
        { status: 'pending' },
        { status: 'applied' },
        { status: 'interview_scheduled' },
        { status: 'accepted' },
        { status: 'rejected' },
        { status: 'withdrawn' }
    ]);

    assert.equal(analytics.totalApplications, 6);
    assert.equal(analytics.pendingApplications, 2);
    assert.equal(analytics.interviewingApplications, 1);
    assert.equal(analytics.offeredApplications, 1);
    assert.equal(analytics.acceptedApplications, 1);
    assert.equal(analytics.interviewRate, 33);
});

test('course certificate response merges both stored fields without duplicates or data loss', () => {
    const certifications = normalizeCourseCertifications({
        certifications: [{
            name: 'Cloud Credential',
            issuer: 'Example Issuer',
            level: 'Associate',
            link: 'https://example.test/credential',
            fee: 'Varies'
        }],
        certificateLinks: [{
            label: 'Cloud Credential',
            url: 'https://example.test/credential',
            type: 'Paid',
            amount: 25
        }]
    });

    assert.equal(certifications.length, 1);
    assert.equal(certifications[0].name, 'Cloud Credential');
    assert.equal(certifications[0].issuer, 'Example Issuer');
    assert.equal(certifications[0].level, 'Associate');
    assert.equal(certifications[0].fee, 'Varies');
    assert.equal(certifications[0].amount, 25);
});

test('search display helpers handle missing course, job, and nested stream relationships', async () => {
    const { courseRoleLabel, courseRolePath, jobRoleLabel, roleContextLabel, salaryRangeLabel } = await frontendModule('../../frontend/src/pages/searchResultUtils.js');

    assert.equal(courseRoleLabel({ title: 'Unlinked course', role: null }), 'Not linked to a role');
    assert.equal(courseRolePath({ title: 'Unlinked course', role: null }), null);
    assert.equal(jobRoleLabel({ role: null }), 'Role not specified');
    assert.equal(salaryRangeLabel({ salaryRange: '80k-100k' }), '80k-100k');
    assert.equal(salaryRangeLabel({ salary: 'Legacy range' }), 'Legacy range');
    assert.equal(salaryRangeLabel({}), 'Salary not listed');
    assert.equal(roleContextLabel({ subDomain: { name: 'Data Science' } }), 'Data Science');
    assert.equal(roleContextLabel({ subDomain: null }), 'Career role');
});

test('search terms are escaped so punctuation is treated literally', () => {
    const literalRegex = new RegExp(escapeSearchTerm('C++ (entry-level)'), 'i');
    assert.equal(literalRegex.test('C++ (entry-level) role'), true);
    assert.equal(literalRegex.test('Cxxxxx entry-level role'), false);
});
