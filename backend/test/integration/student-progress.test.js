const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');

const { setupTestHooks } = require('./setup');
const { api, authHeader } = require('./helpers');
const { createCourse, createUser } = require('./factories');

const User = require('../../models/User');

setupTestHooks();

const genericAuthError = { success: false, message: 'Not authorized to access this route' };

const updateSkill = (user, body) => api()
    .post('/api/user/skill-progress')
    .set(authHeader(user))
    .send(body);

const trackCourse = (user, body) => api()
    .post('/api/user/course-progress')
    .set(authHeader(user))
    .send(body);

test('rejects progress requests without a valid token', async () => {
    for (const path of ['/api/user/skill-progress', '/api/user/course-progress']) {
        const missing = await api().post(path).send({});
        assert.equal(missing.status, 401);
        assert.deepEqual(missing.body, genericAuthError);

        const malformed = await api()
            .post(path)
            .set('Authorization', 'Bearer not-a-real-token')
            .send({});
        assert.equal(malformed.status, 401);
        assert.deepEqual(malformed.body, genericAuthError);
    }
});

// Skill progress

test('rejects skill progress without a skill or level', async () => {
    const user = await createUser();

    const empty = await updateSkill(user, {});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.success, false);
    assert.ok(empty.body.errors.some(message => /Skill is required/.test(message)));
    assert.ok(empty.body.errors.some(message => /Level is required/.test(message)));

    const blankSkill = await updateSkill(user, { skill: '   ', level: 'Beginner' });
    assert.equal(blankSkill.status, 400);
    assert.ok(blankSkill.body.errors.some(message => /Skill is required/.test(message)));

    const missingLevel = await updateSkill(user, { skill: 'React' });
    assert.equal(missingLevel.status, 400);
    assert.ok(missingLevel.body.errors.some(message => /Level is required/.test(message)));

    const stored = await User.findById(user._id);
    assert.equal(stored.skillProgress.length, 0);
});

test('adds a skill and persists it for the current student', async () => {
    const user = await createUser();

    const response = await updateSkill(user, { skill: 'React', level: 'Intermediate' });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    assert.equal(response.body.data.length, 1);
    assert.equal(response.body.data[0].skill, 'React');
    assert.equal(response.body.data[0].level, 'Intermediate');

    const stored = await User.findById(user._id);
    assert.equal(stored.skillProgress.length, 1);
    assert.equal(stored.skillProgress[0].skill, 'React');
    assert.equal(stored.skillProgress[0].level, 'Intermediate');
});

test('updates an existing skill without creating a duplicate', async () => {
    const user = await createUser();

    await updateSkill(user, { skill: 'React', level: 'Beginner' });
    await updateSkill(user, { skill: 'Node.js', level: 'Intermediate' });
    const response = await updateSkill(user, { skill: 'React', level: 'Advanced' });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 2);
    const react = response.body.data.find(item => item.skill === 'React');
    assert.equal(react.level, 'Advanced');

    const stored = await User.findById(user._id);
    assert.equal(stored.skillProgress.filter(item => item.skill === 'React').length, 1);
    assert.equal(stored.skillProgress.find(item => item.skill === 'React').level, 'Advanced');
});

test('rejects a skill level outside the schema enum', async () => {
    const user = await createUser();

    const response = await updateSkill(user, { skill: 'Rust', level: 'Expert' });

    assert.equal(response.status, 400, 'expected an invalid proficiency level to be rejected');
    assert.equal(response.body.success, false);

    const stored = await User.findById(user._id);
    assert.equal(stored.skillProgress.length, 0);
});

test('accepts every allowed skill level', async () => {
    const user = await createUser();
    const levels = ['Beginner', 'Intermediate', 'Advanced'];

    for (const [index, level] of levels.entries()) {
        const skill = `Skill ${index}`;
        const response = await updateSkill(user, { skill, level });

        assert.equal(response.status, 200);
        assert.equal(response.body.success, true);
        assert.equal(response.body.data.find(item => item.skill === skill).level, level);
    }

    const stored = await User.findById(user._id);
    assert.deepEqual(stored.skillProgress.map(item => item.level), levels);
});

test('rejects an invalid level update and preserves the previous valid level', async () => {
    const user = await createUser();
    await updateSkill(user, { skill: 'Rust', level: 'Beginner' });

    const response = await updateSkill(user, { skill: 'Rust', level: 'Expert' });

    assert.equal(response.status, 400);
    assert.equal(response.body.success, false);
    assert.ok(response.body.errors.some(message => /Level must be one of Beginner, Intermediate, or Advanced/.test(message)));

    const stored = await User.findById(user._id);
    assert.equal(stored.skillProgress.length, 1);
    assert.equal(stored.skillProgress[0].skill, 'Rust');
    assert.equal(stored.skillProgress[0].level, 'Beginner');
});

test("keeps one student's skills separate from another's", async () => {
    const firstStudent = await createUser();
    const secondStudent = await createUser();

    await updateSkill(firstStudent, { skill: 'React', level: 'Beginner' });
    await updateSkill(secondStudent, { skill: 'Python', level: 'Advanced' });

    const storedFirst = await User.findById(firstStudent._id);
    const storedSecond = await User.findById(secondStudent._id);
    assert.deepEqual(storedFirst.skillProgress.map(item => item.skill), ['React']);
    assert.deepEqual(storedSecond.skillProgress.map(item => item.skill), ['Python']);
});

// Course progress

test('rejects malformed course progress input', async () => {
    const user = await createUser();
    const course = await createCourse();

    const empty = await trackCourse(user, {});
    assert.equal(empty.status, 400);
    assert.equal(empty.body.success, false);
    assert.ok(empty.body.errors.some(message => /Course ID is required/.test(message)));
    assert.ok(empty.body.errors.some(message => /Completion percentage is required/.test(message)));
    assert.ok(empty.body.errors.some(message => /isCompleted is required/.test(message)));

    const invalidId = await trackCourse(user, {
        courseId: 'not-an-id',
        completionPercentage: 10,
        isCompleted: false
    });
    assert.equal(invalidId.status, 400);
    assert.ok(invalidId.body.errors.some(message => /Invalid course id/.test(message)));

    const tooHigh = await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: 101,
        isCompleted: false
    });
    assert.equal(tooHigh.status, 400);
    assert.ok(tooHigh.body.errors.some(message => /between 0 and 100/.test(message)));

    const negative = await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: -1,
        isCompleted: false
    });
    assert.equal(negative.status, 400);
    assert.ok(negative.body.errors.some(message => /between 0 and 100/.test(message)));

    const invalidCompleted = await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: 10,
        isCompleted: 'yes'
    });
    assert.equal(invalidCompleted.status, 400);
    assert.ok(invalidCompleted.body.errors.some(message => /isCompleted must be true or false/.test(message)));

    const stored = await User.findById(user._id);
    assert.equal(stored.courseProgress.length, 0);
});

test('tracks course progress and persists completion state', async () => {
    const user = await createUser();
    const course = await createCourse();

    const response = await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: 40,
        isCompleted: false
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.success, true);
    const progress = response.body.data.courseProgress;
    assert.equal(progress.length, 1);
    assert.equal(progress[0].course._id, course._id.toString());
    assert.equal(progress[0].completionPercentage, 40);
    assert.equal(progress[0].isCompleted, false);
    assert.ok(progress[0].startedAt);
    assert.equal(progress[0].completedAt, null);

    const stored = await User.findById(user._id);
    assert.equal(stored.courseProgress.length, 1);
    assert.equal(stored.courseProgress[0].course.toString(), course._id.toString());
    assert.equal(stored.courseProgress[0].completionPercentage, 40);
    assert.equal(stored.courseProgress[0].isCompleted, false);
    assert.ok(stored.courseProgress[0].startedAt);
    assert.equal(stored.courseProgress[0].completedAt, null);
});

test('updates existing course progress instead of duplicating it', async () => {
    const user = await createUser();
    const course = await createCourse();

    const first = await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: 40,
        isCompleted: false
    });
    assert.equal(first.status, 200);
    const startedAt = first.body.data.courseProgress[0].startedAt;

    const second = await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: 100,
        isCompleted: true
    });

    assert.equal(second.status, 200);
    const progress = second.body.data.courseProgress;
    assert.equal(progress.length, 1);
    assert.equal(progress[0].completionPercentage, 100);
    assert.equal(progress[0].isCompleted, true);
    assert.equal(progress[0].startedAt, startedAt);
    assert.ok(progress[0].completedAt);

    const stored = await User.findById(user._id);
    assert.equal(stored.courseProgress.length, 1);
    assert.equal(stored.courseProgress[0].completionPercentage, 100);
    assert.equal(stored.courseProgress[0].isCompleted, true);
    assert.ok(stored.courseProgress[0].completedAt);
});

test('rejects course progress for a course that does not exist', async () => {
    const user = await createUser();
    const missingCourseId = new mongoose.Types.ObjectId().toString();

    const response = await trackCourse(user, {
        courseId: missingCourseId,
        completionPercentage: 10,
        isCompleted: false
    });

    assert.equal(response.status, 404, 'expected a dangling course reference to be rejected');

    const stored = await User.findById(user._id);
    assert.equal(stored.courseProgress.length, 0);
});

test('rejects an unknown course update and preserves existing progress', async () => {
    const user = await createUser();
    const course = await createCourse();
    await trackCourse(user, {
        courseId: course._id.toString(),
        completionPercentage: 40,
        isCompleted: false
    });

    const response = await trackCourse(user, {
        courseId: new mongoose.Types.ObjectId().toString(),
        completionPercentage: 90,
        isCompleted: true
    });

    assert.equal(response.status, 404);
    assert.deepEqual(response.body, { success: false, message: 'Course not found' });

    const stored = await User.findById(user._id);
    assert.equal(stored.courseProgress.length, 1);
    assert.equal(stored.courseProgress[0].course.toString(), course._id.toString());
    assert.equal(stored.courseProgress[0].completionPercentage, 40);
    assert.equal(stored.courseProgress[0].isCompleted, false);
    assert.equal(stored.courseProgress[0].completedAt, null);
});

test("keeps course progress separate from another student's", async () => {
    const firstStudent = await createUser();
    const secondStudent = await createUser();
    const firstCourse = await createCourse();
    const secondCourse = await createCourse();

    await trackCourse(firstStudent, {
        courseId: firstCourse._id.toString(),
        completionPercentage: 20,
        isCompleted: false
    });
    await trackCourse(secondStudent, {
        courseId: secondCourse._id.toString(),
        completionPercentage: 80,
        isCompleted: true
    });

    const storedFirst = await User.findById(firstStudent._id);
    const storedSecond = await User.findById(secondStudent._id);
    assert.equal(storedFirst.courseProgress.length, 1);
    assert.equal(storedFirst.courseProgress[0].course.toString(), firstCourse._id.toString());
    assert.equal(storedSecond.courseProgress.length, 1);
    assert.equal(storedSecond.courseProgress[0].course.toString(), secondCourse._id.toString());
});
