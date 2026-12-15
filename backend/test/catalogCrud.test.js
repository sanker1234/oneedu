const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createMutationHandlers } = require('../utils/catalogMutationHandlers');

const createFakeModel = () => {
    const records = new Map();
    let nextId = 0;

    function FakeModel(data) {
        Object.assign(this, data);
        this._id = data._id || `catalog-${++nextId}`;
        if (this.isActive === undefined) this.isActive = true;
    }

    FakeModel.prototype.toObject = function () {
        return { ...this };
    };
    FakeModel.prototype.set = function (data) {
        Object.assign(this, data);
    };
    FakeModel.prototype.save = async function () {
        records.set(this._id, this);
        return this;
    };
    FakeModel.findById = async id => records.get(id) || null;

    return { FakeModel, records };
};

const makeResponse = () => ({
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
});

const makeHandlers = ({ model, fields, rejectDuplicate = false, rejectValidation = false, audit = [] }) => createMutationHandlers({
    config: { model, fields },
    entityType: 'course',
    validateReferences: async (_type, data) => {
        if (rejectValidation && data.role === 'invalid-role') throw Object.assign(new Error('Invalid role reference'), { status: 400 });
    },
    duplicateExists: async () => rejectDuplicate,
    logAdminChange: async (_req, action, _type, entity) => audit.push({ action, id: entity._id }),
    sendError: (res, error) => res.status(error.status || 500).json({ success: false, message: error.message })
});

test('shared catalogue CRUD handlers create, update and deactivate all catalog entity types safely', async () => {
    const entityTypes = [
        { entity: 'stream', fields: ['name', 'description', 'isActive'] },
        { entity: 'subDomain', fields: ['name', 'stream', 'skills', 'isActive'] },
        { entity: 'role', fields: ['title', 'subDomain', 'skills', 'requiredSkills', 'isActive'] },
        { entity: 'course', fields: ['title', 'provider', 'skill', 'isActive'] },
        { entity: 'certification', fields: ['name', 'issuer', 'subDomain', 'isActive'] },
        { entity: 'job', fields: ['title', 'company', 'role', 'requirements', 'isActive'] }
    ];

    for (const { entity, fields } of entityTypes) {
        const { FakeModel, records } = createFakeModel();
        const audit = [];
        const handlers = createMutationHandlers({
            config: { model: FakeModel, fields },
            entityType: entity,
            validateReferences: async () => {},
            duplicateExists: async () => false,
            logAdminChange: async (_req, action, _entityType, record) => audit.push({ action, id: record._id }),
            sendError: (res, error) => res.status(error.status || 500).json({ success: false, message: error.message })
        });
        const primaryField = fields.find(field => field !== 'isActive');
        const createResponse = makeResponse();
        await handlers.create({ body: { [primaryField]: `${entity} record`, isActive: true, injected: 'ignored' }, user: { id: 'admin-id' } }, createResponse);
        assert.equal(createResponse.statusCode, 201, `${entity} create`);
        assert.equal(createResponse.body.data.injected, undefined, `${entity} ignores unsupported fields`);

        const recordId = createResponse.body.data._id;
        records.get(recordId).studentReference = 'existing-linked-data';
        const updateResponse = makeResponse();
        await handlers.update({ params: { id: recordId }, body: { [primaryField]: `${entity} updated` }, user: { id: 'admin-id' } }, updateResponse);
        assert.equal(updateResponse.statusCode, 200, `${entity} update`);
        assert.equal(updateResponse.body.data.studentReference, 'existing-linked-data', `${entity} preserves unrelated references`);

        const deactivateResponse = makeResponse();
        await handlers.deactivate({ params: { id: recordId }, user: { id: 'admin-id' } }, deactivateResponse);
        assert.equal(deactivateResponse.statusCode, 200, `${entity} deactivate`);
        assert.equal(deactivateResponse.body.data.isActive, false, `${entity} deactivates instead of deleting`);
        assert.equal(records.has(recordId), true, `${entity} record remains stored`);
        assert.deepEqual(audit.map(entry => entry.action), ['created', 'updated', 'deactivated']);
    }
});

test('catalogue CRUD handlers reject duplicate and invalid-reference requests without saving', async () => {
    const { FakeModel, records } = createFakeModel();
    const handlers = makeHandlers({ model: FakeModel, fields: ['title', 'provider', 'role'], rejectDuplicate: true });
    const duplicateResponse = makeResponse();
    await handlers.create({ body: { title: 'Duplicate', provider: 'Provider' } }, duplicateResponse);
    assert.equal(duplicateResponse.statusCode, 409);
    assert.equal(records.size, 0);

    const invalidHandlers = makeHandlers({ model: FakeModel, fields: ['title', 'provider', 'role'], rejectValidation: true });
    const invalidResponse = makeResponse();
    await invalidHandlers.create({ body: { title: 'Invalid', provider: 'Provider', role: 'invalid-role' } }, invalidResponse);
    assert.equal(invalidResponse.statusCode, 400);
    assert.equal(records.size, 0);
});
