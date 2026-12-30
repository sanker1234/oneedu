import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import PageTransition from '../components/PageTransition';
import { Alert, Badge, Button, PageIntro } from '../components/ui';
import DiscoveryOverview from '../components/discovery/DiscoveryOverview';
import DiscoveryFilters from '../components/discovery/DiscoveryFilters';
import DiscoveryJobsTable from '../components/discovery/DiscoveryJobsTable';
import DiscoveryJobDetail from '../components/discovery/DiscoveryJobDetail';
import DiscoveryPublishDialog from '../components/discovery/DiscoveryPublishDialog';
import { useDebouncedValue } from '../lib/useDebouncedValue';
import {
  DISCOVERY_PAGE_SIZE,
  EMPTY_DISCOVERY_FILTERS,
  buildDiscoveryQuery,
  friendlyDiscoveryError,
  publishOutcomeMessage,
  recordIsPublished,
} from '../lib/discoveryReview';
import {
  approveDiscoveryJob,
  getDiscoveryJob,
  listDiscoveryJobs,
  listDiscoverySources,
  publishDiscoveryJob,
  reconsiderDiscoveryJob,
  rejectDiscoveryJob,
  reviewDiscoveryJob,
} from '../api/discoveryAdmin';

const EMPTY_COUNTS = { pending: null, approved: null, rejected: null, published: null };
const EMPTY_PAGINATION = { page: 1, pages: 1, total: 0, limit: DISCOVERY_PAGE_SIZE };

const AdminDiscoveryJobs = () => {
  const [filters, setFilters] = useState(EMPTY_DISCOVERY_FILTERS);
  const [page, setPage] = useState(1);
  const debouncedQ = useDebouncedValue(filters.q, 250);
  const debouncedProvider = useDebouncedValue(filters.provider, 250);

  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [countsLoading, setCountsLoading] = useState(true);
  const [countsError, setCountsError] = useState('');

  const [sources, setSources] = useState([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [sourcesError, setSourcesError] = useState('');

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [actionBusy, setActionBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [publishResult, setPublishResult] = useState(null);

  const detailControllerRef = useRef(null);

  const queryFilters = useMemo(
    () => ({ ...filters, q: debouncedQ, provider: debouncedProvider }),
    [filters, debouncedQ, debouncedProvider]
  );
  const queryParams = useMemo(
    () => buildDiscoveryQuery(queryFilters, page, DISCOVERY_PAGE_SIZE),
    [queryFilters, page]
  );
  const queryKey = JSON.stringify(queryParams);

  // Paginated list: only the current page is ever requested from the backend.
  useEffect(() => {
    const controller = new AbortController();
    setListLoading(true);
    setListError('');

    listDiscoveryJobs(queryParams, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const nextRecords = Array.isArray(data?.data) ? data.data : [];
        const nextPagination = data?.pagination || {
          page,
          limit: DISCOVERY_PAGE_SIZE,
          total: nextRecords.length,
          pages: 1,
        };
        setRecords(nextRecords);
        setPagination(nextPagination);
        if (nextPagination.total > 0 && page > Math.max(nextPagination.pages, 1)) {
          setPage(Math.max(nextPagination.pages, 1));
        }
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.code === 'ERR_CANCELED') return;
        setRecords([]);
        setPagination(EMPTY_PAGINATION);
        setListError(friendlyDiscoveryError(error, 'Discovered jobs could not be loaded.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setListLoading(false);
      });

    return () => controller.abort();
    // queryKey captures every query parameter; page is included for the clamp fallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, refreshTick]);

  // Catalogue-wide pending/approved/rejected totals. Published is not exposed by the API.
  useEffect(() => {
    const controller = new AbortController();
    setCountsLoading(true);
    setCountsError('');

    const fetchTotal = (approvalStatus) =>
      listDiscoveryJobs({ approvalStatus, page: 1, limit: 1 }, { signal: controller.signal }).then(
        (data) => data?.pagination?.total ?? data?.total ?? 0
      );

    Promise.all([fetchTotal('pending'), fetchTotal('approved'), fetchTotal('rejected')])
      .then(([pending, approved, rejected]) => {
        if (controller.signal.aborted) return;
        setCounts({ pending, approved, rejected, published: null });
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.code === 'ERR_CANCELED') return;
        setCounts(EMPTY_COUNTS);
        setCountsError(friendlyDiscoveryError(error, 'Overview counts could not be loaded.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setCountsLoading(false);
      });

    return () => controller.abort();
  }, [refreshTick]);

  useEffect(() => {
    const controller = new AbortController();
    setSourcesLoading(true);
    setSourcesError('');

    listDiscoverySources({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setSources(Array.isArray(data?.data) ? data.data : []);
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.code === 'ERR_CANCELED') return;
        setSources([]);
        setSourcesError(friendlyDiscoveryError(error, 'Discovery sources could not be loaded.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setSourcesLoading(false);
      });

    return () => controller.abort();
  }, [refreshTick]);

  const loadDetail = useCallback(async (id) => {
    if (!id) return null;
    detailControllerRef.current?.abort();
    const controller = new AbortController();
    detailControllerRef.current = controller;
    setDetailLoading(true);
    setDetailError('');

    try {
      const data = await getDiscoveryJob(id, { signal: controller.signal });
      if (controller.signal.aborted) return null;
      const next = data?.data || null;
      if (next) setDetail(next);
      return next;
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED') return null;
      setDetailError(friendlyDiscoveryError(error, 'The discovery record could not be refreshed.'));
      return null;
    } finally {
      if (detailControllerRef.current === controller) {
        setDetailLoading(false);
        detailControllerRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedId) return undefined;
    loadDetail(selectedId);
    return () => {
      detailControllerRef.current?.abort();
      detailControllerRef.current = null;
    };
  }, [selectedId, loadDetail]);

  useEffect(
    () => () => {
      detailControllerRef.current?.abort();
      detailControllerRef.current = null;
    },
    []
  );

  const openDetail = (record) => {
    if (!record?._id) return;
    setNotice('');
    setActionError('');
    setDetailError('');
    setDetail(record);
    setSelectedId(record._id);
  };

  const closeDetail = () => {
    detailControllerRef.current?.abort();
    detailControllerRef.current = null;
    setSelectedId(null);
    setDetail(null);
    setDetailLoading(false);
    setDetailError('');
    setActionError('');
  };

  const bumpRefresh = () => setRefreshTick((tick) => tick + 1);

  const applyUpdatedRecord = (updated) => {
    if (updated?._id) {
      setDetail((current) => (current && current._id === updated._id ? { ...current, ...updated } : current));
    }
    bumpRefresh();
  };

  const handleRefresh = () => {
    bumpRefresh();
    if (selectedId) loadDetail(selectedId);
  };

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(EMPTY_DISCOVERY_FILTERS);
    setPage(1);
  };

  const runAction = async (key, request, successMessage) => {
    if (actionBusy) return false;
    setActionBusy(key);
    setActionError('');
    setNotice('');
    try {
      const data = await request();
      const updated = data?.data || null;
      applyUpdatedRecord(updated);
      setNotice(typeof successMessage === 'function' ? successMessage(updated) : successMessage);
      return true;
    } catch (error) {
      setActionError(friendlyDiscoveryError(error, 'The discovery action could not be completed.'));
      return false;
    } finally {
      setActionBusy('');
    }
  };

  const handleApprove = () =>
    runAction(
      'approve',
      () => approveDiscoveryJob(selectedId),
      'Discovery record approved. Approval does not publish the job — use Publish when ready.'
    );

  const handleReject = () =>
    runAction(
      'reject',
      () => rejectDiscoveryJob(selectedId),
      'Discovery record rejected. No student-facing job was created or changed.'
    );

  const handleReconsider = () =>
    runAction(
      'reconsider',
      () => reconsiderDiscoveryJob(selectedId),
      'Discovery record moved back to pending review.'
    );

  const handleSaveReview = async (payload) => {
    if (actionBusy) throw new Error('Another action is already in progress.');
    setActionBusy('review');
    setNotice('');
    setActionError('');
    try {
      const data = await reviewDiscoveryJob(selectedId, payload);
      const updated = data?.data || null;
      applyUpdatedRecord(updated);
      setNotice('Review changes saved. Provider data was preserved.');
      return updated;
    } catch (error) {
      throw new Error(friendlyDiscoveryError(error, 'Unable to save the review changes.'));
    } finally {
      setActionBusy('');
    }
  };

  const openPublish = () => {
    setPublishError('');
    setPublishResult(null);
    setPublishOpen(true);
  };

  const closePublish = () => {
    if (publishing) return;
    setPublishOpen(false);
    setPublishError('');
    setPublishResult(null);
  };

  const handleConfirmPublish = async (roleId) => {
    if (publishing) return;
    setPublishing(true);
    setPublishError('');
    setNotice('');
    try {
      const data = await publishDiscoveryJob(selectedId, roleId);
      const result = data?.data || null;
      setPublishResult(result);
      if (result?.record) applyUpdatedRecord(result.record);
      else bumpRefresh();
      setNotice(publishOutcomeMessage(result));
    } catch (error) {
      const friendly = friendlyDiscoveryError(error, 'The job could not be published.');
      const status = error?.response?.status;
      const timedOut = error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT';

      if (status === 409 || timedOut) {
        // The publish may already have completed; refresh before allowing another attempt.
        const refreshed = await loadDetail(selectedId);
        bumpRefresh();
        if (refreshed && recordIsPublished(refreshed)) {
          const recovered = {
            record: refreshed,
            job: { _id: refreshed.publishedJobId },
            alreadyPublished: true,
          };
          setPublishResult(recovered);
          setPublishError('');
          setNotice(publishOutcomeMessage(recovered));
        } else {
          setPublishError(friendly);
        }
      } else {
        setPublishError(friendly);
      }
    } finally {
      setPublishing(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <PageIntro
          eyebrow="Administration · Discovery"
          title="Job review"
          description="Review discovered job records, correct their details without altering provider data, and publish approved records to the student job catalogue as a separate explicit action."
          actions={
            <>
              <Button as={Link} to="/admin" variant="secondary" icon={ArrowLeft}>
                Admin console
              </Button>
              <Button
                variant="secondary"
                icon={RefreshCw}
                loading={listLoading}
                onClick={handleRefresh}
              >
                Refresh
              </Button>
            </>
          }
        />

        <div className="mt-8 space-y-7">
          <DiscoveryOverview counts={counts} loading={countsLoading} error={countsError} />

          <DiscoveryFilters
            filters={filters}
            onChange={updateFilter}
            onClear={clearFilters}
            sources={sources}
            sourcesLoading={sourcesLoading}
            sourcesError={sourcesError}
            disabled={false}
          />

          {notice ? (
            <Alert tone="success" onDismiss={() => setNotice('')}>
              {notice}
            </Alert>
          ) : null}

          <section aria-labelledby="discovery-list-heading" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2
                  id="discovery-list-heading"
                  className="font-display text-xl font-semibold tracking-tight text-ink"
                >
                  Discovered jobs
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
                  Paginated results from the discovery review API. Use the filters to narrow the catalogue; the
                  overview counts above always reflect the whole discovery catalogue.
                </p>
              </div>
              {!listLoading && !listError ? (
                <Badge tone="neutral">
                  {pagination.total} {pagination.total === 1 ? 'matching record' : 'matching records'}
                </Badge>
              ) : null}
            </div>

            <DiscoveryJobsTable
              records={records}
              loading={listLoading}
              error={listError}
              onRetry={bumpRefresh}
              onSelect={openDetail}
              onClearFilters={clearFilters}
              pagination={pagination}
              page={page}
              onPageChange={setPage}
            />
          </section>
        </div>
      </div>

      {selectedId && detail ? (
        <DiscoveryJobDetail
          key={selectedId}
          open
          record={detail}
          onClose={closeDetail}
          onRefresh={() => (selectedId ? loadDetail(selectedId) : undefined)}
          detailLoading={detailLoading}
          detailError={detailError}
          actionError={actionError}
          actionBusy={actionBusy}
          suspended={publishOpen}
          onApprove={handleApprove}
          onReject={handleReject}
          onReconsider={handleReconsider}
          onSaveReview={handleSaveReview}
          onPublish={openPublish}
        />
      ) : null}

      {publishOpen && detail ? (
        <DiscoveryPublishDialog
          key={`publish-${detail._id}`}
          open
          record={detail}
          onClose={closePublish}
          onConfirm={handleConfirmPublish}
          publishing={publishing}
          error={publishError}
          result={publishResult}
        />
      ) : null}
    </PageTransition>
  );
};

export default AdminDiscoveryJobs;
