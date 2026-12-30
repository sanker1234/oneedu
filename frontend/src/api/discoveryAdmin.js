import API from './axios';

const unwrap = (response) => response.data;

export const listDiscoveryJobs = (params = {}, config = {}) =>
  API.get('/admin/discovery/jobs', { params, ...config }).then(unwrap);

export const getDiscoveryJob = (id, config = {}) =>
  API.get(`/admin/discovery/jobs/${id}`, config).then(unwrap);

export const approveDiscoveryJob = (id, config = {}) =>
  API.patch(`/admin/discovery/jobs/${id}/approve`, undefined, config).then(unwrap);

export const rejectDiscoveryJob = (id, config = {}) =>
  API.patch(`/admin/discovery/jobs/${id}/reject`, undefined, config).then(unwrap);

export const reconsiderDiscoveryJob = (id, config = {}) =>
  API.patch(`/admin/discovery/jobs/${id}/reconsider`, undefined, config).then(unwrap);

export const reviewDiscoveryJob = (id, payload, config = {}) =>
  API.patch(`/admin/discovery/jobs/${id}/review`, payload, config).then(unwrap);

export const publishDiscoveryJob = (id, role, config = {}) =>
  API.post(`/admin/discovery/jobs/${id}/publish`, { role }, config).then(unwrap);

export const listDiscoverySources = (config = {}) =>
  API.get('/discovery/sources', config).then(unwrap);

export const listActiveRoles = ({ q = '', page = 1, limit = 8 } = {}, config = {}) =>
  API.get('/admin/roles', {
    params: { status: 'active', q: q || undefined, page, limit },
    ...config,
  }).then(unwrap);
