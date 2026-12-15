const createMutationHandlers = ({ config, entityType, validateReferences, duplicateExists, logAdminChange, sendError }) => {
    const create = async (req, res) => {
        try {
            const payload = Object.fromEntries(
                config.fields.filter(field => Object.hasOwn(req.body, field)).map(field => [field, req.body[field]])
            );
            await validateReferences(entityType, payload);
            if (await duplicateExists(config, payload)) {
                return res.status(409).json({ success: false, message: 'A matching catalogue record already exists' });
            }
            const entity = new config.model(payload);
            await entity.save();
            req.catalogChangedFields = Object.keys(payload);
            await logAdminChange(req, 'created', entityType, entity);
            return res.status(201).json({ success: true, data: entity });
        } catch (error) {
            return sendError(res, error);
        }
    };

    const update = async (req, res) => {
        try {
            const entity = await config.model.findById(req.params.id);
            if (!entity) return res.status(404).json({ success: false, message: 'Catalogue record not found' });
            const payload = Object.fromEntries(
                config.fields.filter(field => Object.hasOwn(req.body, field)).map(field => [field, req.body[field]])
            );
            const candidate = { ...entity.toObject(), ...payload };
            await validateReferences(entityType, candidate);
            if (await duplicateExists(config, candidate, entity._id)) {
                return res.status(409).json({ success: false, message: 'A matching catalogue record already exists' });
            }
            if (entityType === 'course') {
                for (const field of ['stream', 'subDomain']) {
                    if (!Object.hasOwn(payload, field) && candidate[field]) payload[field] = candidate[field];
                }
            }
            entity.set(payload);
            await entity.save();
            req.catalogChangedFields = Object.keys(payload);
            await logAdminChange(req, 'updated', entityType, entity);
            return res.status(200).json({ success: true, data: entity });
        } catch (error) {
            return sendError(res, error);
        }
    };

    const deactivate = async (req, res) => {
        try {
            const entity = await config.model.findById(req.params.id);
            if (!entity) return res.status(404).json({ success: false, message: 'Catalogue record not found' });
            if (entity.isActive !== false) {
                entity.isActive = false;
                await entity.save();
                req.catalogChangedFields = ['isActive'];
                await logAdminChange(req, 'deactivated', entityType, entity);
            }
            return res.status(200).json({ success: true, data: entity });
        } catch (error) {
            return sendError(res, error);
        }
    };

    return { create, update, deactivate };
};

module.exports = { createMutationHandlers };
