import { Badge } from '../ui';
import { recordIsPublished } from '../../lib/discoveryReview';

const approvalTone = (status) => {
  if (status === 'approved') return 'success';
  if (status === 'rejected') return 'danger';
  return 'warning';
};

export const ApprovalStatusBadge = ({ status }) => (
  <Badge tone={approvalTone(status)} className="capitalize">
    {status || 'unknown'}
  </Badge>
);

export const PublicationStatusBadge = ({ record }) =>
  recordIsPublished(record) ? (
    <Badge tone="info">Published</Badge>
  ) : (
    <Badge tone="neutral">Not published</Badge>
  );

const DiscoveryStatusBadge = ({ record }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <ApprovalStatusBadge status={record?.approvalStatus} />
    <PublicationStatusBadge record={record} />
  </span>
);

export default DiscoveryStatusBadge;
