import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const read = (relativePath) => fs.readFileSync(path.resolve(root, relativePath), 'utf8');

const files = {
  api: read('src/api/discoveryAdmin.js'),
  app: read('src/App.jsx'),
  dashboard: read('src/pages/AdminDashboard.jsx'),
  page: read('src/pages/AdminDiscoveryJobs.jsx'),
  table: read('src/components/discovery/DiscoveryJobsTable.jsx'),
  filters: read('src/components/discovery/DiscoveryFilters.jsx'),
  overview: read('src/components/discovery/DiscoveryOverview.jsx'),
  detail: read('src/components/discovery/DiscoveryJobDetail.jsx'),
  reviewForm: read('src/components/discovery/DiscoveryReviewForm.jsx'),
  publishDialog: read('src/components/discovery/DiscoveryPublishDialog.jsx'),
  audit: read('src/components/discovery/DiscoveryAuditHistory.jsx'),
  badges: read('src/components/discovery/DiscoveryStatusBadge.jsx'),
};

test('API service reuses the shared Axios instance and exact backend routes', () => {
  assert.match(files.api, /import API from '\.\/axios';/);
  for (const route of [
    '/admin/discovery/jobs',
    '/admin/discovery/jobs/${id}',
    '/admin/discovery/jobs/${id}/approve',
    '/admin/discovery/jobs/${id}/reject',
    '/admin/discovery/jobs/${id}/reconsider',
    '/admin/discovery/jobs/${id}/review',
    '/admin/discovery/jobs/${id}/publish',
    '/discovery/sources',
    '/admin/roles',
  ]) {
    assert.ok(files.api.includes(route), `missing API route: ${route}`);
  }
  assert.match(files.api, /API\.post\(`\/admin\/discovery\/jobs\/\$\{id\}\/publish`, \{ role \}/);
  assert.match(files.api, /status: 'active'/);
});

test('admin route is protected and navigation links Discovery to Job review', () => {
  assert.match(files.app, /import AdminDiscoveryJobs from '\.\/pages\/AdminDiscoveryJobs';/);
  const routeBlock = files.app.slice(files.app.indexOf('path="/admin/discovery"'));
  assert.ok(routeBlock.length > 0, 'missing /admin/discovery route');
  assert.match(routeBlock.slice(0, 260), /<ProtectedRoute adminOnly>/);
  assert.match(routeBlock.slice(0, 260), /<AdminDiscoveryJobs \/>/);

  assert.match(files.dashboard, /import \{ Link \} from 'react-router-dom';/);
  assert.match(files.dashboard, /to="\/admin\/discovery"/);
  assert.match(files.dashboard, /Discovery/);
  assert.match(files.dashboard, /Job review/);
});

test('page paginates through the API and loads catalogue-wide counts separately', () => {
  assert.match(files.page, /buildDiscoveryQuery\(queryFilters, page, DISCOVERY_PAGE_SIZE\)/);
  assert.match(files.page, /listDiscoveryJobs\(queryParams, \{ signal: controller\.signal \}\)/);
  assert.match(files.page, /fetchTotal\('pending'\)/);
  assert.match(files.page, /fetchTotal\('approved'\)/);
  assert.match(files.page, /fetchTotal\('rejected'\)/);
  assert.match(files.page, /limit: 1/);
  assert.match(files.page, /published: null/);
  assert.doesNotMatch(files.page, /approvalStatus: 'published'/);
  assert.match(files.page, /AbortController/);
  assert.match(files.page, /signal: controller\.signal/);
  assert.match(files.page, /friendlyDiscoveryError/);
  assert.match(files.page, /onRetry=\{bumpRefresh\}/);
});

test('overview never fabricates the published count', () => {
  assert.match(files.overview, /does not expose a published-count filter/);
  assert.match(files.overview, /item\.value \?\? '—'/);
});

test('filters cover search, approval status, source, provider and clear filters', () => {
  for (const label of ['Search', 'Approval status', 'Source', 'Provider']) {
    assert.ok(files.filters.includes(label), `missing filter label: ${label}`);
  }
  assert.match(files.filters, /Clear filters/);
  assert.match(files.filters, /All statuses/);
  assert.match(files.filters, /option value="pending"/);
  assert.match(files.filters, /option value="approved"/);
  assert.match(files.filters, /option value="rejected"/);
  assert.match(files.filters, /sourcesError/);
});

test('table has required columns, states, pagination and responsive card layout', () => {
  for (const heading of ['Job', 'Provider', 'Location', 'Salary', 'Dates', 'Status', 'Actions']) {
    assert.ok(files.table.includes(heading), `missing table column: ${heading}`);
  }
  assert.match(files.table, /Loading discovered jobs/);
  assert.match(files.table, /ErrorState/);
  assert.match(files.table, /EmptyState/);
  assert.match(files.table, /Previous/);
  assert.match(files.table, /Next/);
  assert.match(files.table, /hidden overflow-x-auto .*lg:block/);
  assert.match(files.table, /lg:hidden/);
  assert.match(files.table, /record\.effectiveValues/);
  assert.match(files.table, /ApprovalStatusBadge/);
  assert.match(files.table, /PublicationStatusBadge/);
});

test('detail view exposes provider data, admin edit distinction, safe links, text-only description and audit history', () => {
  assert.match(files.detail, /role="dialog"/);
  assert.match(files.detail, /aria-modal="true"/);
  assert.match(files.detail, /aria-labelledby="discovery-detail-title"/);
  assert.match(files.detail, /Provider and provenance/);
  assert.match(files.detail, /Original listing URL/);
  assert.match(files.detail, /rel="noopener noreferrer"/);
  assert.match(files.detail, /safeHttpUrl/);
  assert.match(files.detail, /Provider value:/);
  assert.match(files.detail, /Admin edited/);
  assert.match(files.detail, /whitespace-pre-wrap/);
  assert.match(files.detail, /DiscoveryAuditHistory/);
  assert.match(files.detail, /DiscoveryReviewForm/);
  assert.match(files.detail, /OneEdu Job ID/);
  assert.match(files.detail, /Discard unsaved review changes\?/);
  assert.match(files.detail, /Reject this discovery record\?/);
  assert.match(files.detail, /Reconsider this rejected record\?/);
  assert.doesNotMatch(files.detail, /dangerouslySetInnerHTML/);
});

test('review form edits only allowed fields and preserves provider originals', () => {
  for (const field of [
    'title',
    'company',
    'location',
    'salaryRange',
    'currency',
    'expiresAt',
    'applicationUrl',
    'requirementsText',
    'preferredSkillsText',
    'description',
    'note',
  ]) {
    assert.ok(files.reviewForm.includes(`'${field}'`), `missing review field: ${field}`);
  }
  assert.match(files.reviewForm, /buildReviewPayload/);
  assert.match(files.reviewForm, /hasReviewChanges/);
  assert.match(files.reviewForm, /validateReviewForm/);
  assert.match(files.reviewForm, /Provider value/);
  assert.match(files.reviewForm, /Save review changes/);
  assert.match(files.reviewForm, /Cancel/);
  assert.doesNotMatch(files.reviewForm, /dangerouslySetInnerHTML/);
});

test('publish dialog requires an explicit active role and explains the separate publish action', () => {
  assert.match(files.publishDialog, /Approval alone never publishes a job/);
  assert.match(files.publishDialog, /type="radio"/);
  assert.match(files.publishDialog, /name="discovery-publish-role"/);
  assert.match(files.publishDialog, /onConfirm\(selectedRole\._id\)/);
  assert.match(files.publishDialog, /disabled=\{!selectedRole \|\| blockingReasons\.length > 0\}/);
  assert.match(files.publishDialog, /listActiveRoles/);
  assert.match(files.publishDialog, /publishBlockingReasons/);
  assert.match(files.publishDialog, /alreadyPublished/);
  assert.match(files.publishDialog, /publishOutcomeMessage/);
  assert.match(files.publishDialog, /No roles are created automatically/);
  assert.match(files.publishDialog, /Job title/);
  assert.match(files.publishDialog, /Company/);
  assert.match(files.publishDialog, /Original listing URL/);
  assert.match(files.publishDialog, /Expiry/);
});

test('page refreshes after mutations and after publish conflicts or timeouts before retry', () => {
  assert.match(files.page, /applyUpdatedRecord/);
  assert.match(files.page, /bumpRefresh\(\)/);
  assert.match(files.page, /setRefreshTick/);
  assert.match(files.page, /status === 409 \|\| timedOut/);
  assert.match(files.page, /loadDetail\(selectedId\)/);
  assert.match(files.page, /recordIsPublished\(refreshed\)/);
  assert.match(files.page, /alreadyPublished: true/);
  assert.match(files.page, /setPublishError/);
});

test('approval, rejection and reconsideration are separate from publishing', () => {
  assert.match(files.page, /approveDiscoveryJob\(selectedId\)/);
  assert.match(files.page, /rejectDiscoveryJob\(selectedId\)/);
  assert.match(files.page, /reconsiderDiscoveryJob\(selectedId\)/);
  assert.match(files.page, /Approval does not publish the job/);
  const approveHandler = files.page.slice(
    files.page.indexOf('const handleApprove'),
    files.page.indexOf('const handleReject')
  );
  assert.ok(approveHandler.includes('approveDiscoveryJob(selectedId)'));
  assert.doesNotMatch(approveHandler, /publishDiscoveryJob/);
  assert.match(files.page, /publishDiscoveryJob\(selectedId, roleId\)/);
});

test('audit history and status text never rely on color alone', () => {
  assert.match(files.audit, /auditActionLabel/);
  assert.match(files.audit, /formatDateTime/);
  assert.match(files.audit, /auditActorLabel/);
  assert.match(files.badges, /ApprovalStatusBadge/);
  assert.match(files.badges, /PublicationStatusBadge/);
  assert.match(files.badges, /Not published/);
  assert.match(files.badges, /Published/);
});

test('discovery UI does not use raw HTML injection or extra token storage', () => {
  const all = Object.values(files).join('\n');
  assert.doesNotMatch(all, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(all, /localStorage|sessionStorage/);
  assert.doesNotMatch(all, /fetch\(/);
});
