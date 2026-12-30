import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRouteStreamSlug } from '../lib/streamContext.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const read = (relativePath) => fs.readFileSync(path.resolve(root, relativePath), 'utf8');

test('extracts the active stream slug from specialization and learning routes', () => {
  assert.equal(
    getRouteStreamSlug('/streams/computer-science-engineering/substreams/cse-ai-machine-learning'),
    'computer-science-engineering'
  );
  assert.equal(
    getRouteStreamSlug('/learn/69b614d56b6106e2f1594e2e', '?stream=computer-science-engineering&substream=cse-cyber-security'),
    'computer-science-engineering'
  );
  assert.equal(
    getRouteStreamSlug('/streams/civil%20engineering', ''),
    'civil engineering'
  );
  assert.equal(getRouteStreamSlug('/learn/abc?role=123'), '');
  assert.equal(getRouteStreamSlug('/dashboard', '?stream=civil-engineering'), '');
  assert.equal(getRouteStreamSlug('/search', ''), '');
});

test('sidebar reflects the viewed stream separately from the profile branch', () => {
  const sidePanel = read('src/components/SidePanel.jsx');
  const app = read('src/App.jsx');

  assert.match(sidePanel, /getRouteStreamSlug\(location\.pathname, location\.search\)/);
  assert.match(sidePanel, /useActiveStream\(\)/);
  assert.match(sidePanel, /Viewing <span/);
  assert.match(sidePanel, /Your branch: \{profileStream\.name\}/);
  assert.match(sidePanel, /stream\._id === activeStreamId/);
  assert.match(sidePanel, /Your branch/);
  assert.match(app, /ActiveStreamProvider/);
});

test('course views declare their stream so internal navigation keeps the correct branch active', () => {
  const learning = read('src/pages/LearningStudio.jsx');
  const role = read('src/pages/RoleDetails.jsx');
  const subStream = read('src/pages/SubStreamDetails.jsx');

  assert.match(learning, /useDeclareActiveStream\(activeStreamId\)/);
  assert.match(learning, /entityId\(course\?\.stream\) \|\| context\.streamId/);
  assert.match(role, /useDeclareActiveStream\(roleStreamId\)/);
  assert.match(role, /role\?\.subDomain\?\.stream/);
  assert.match(subStream, /streamId: stream\?\._id \|\| ''/);
});
