export const courseRolePath = (course) => (
  course?.role?._id ? `/role/${course.role._id}` : null
);

export const courseRoleLabel = (course) => course?.role?.title || 'Not linked to a role';

export const jobRoleLabel = (job) => job?.role?.title || 'Role not specified';

export const salaryRangeLabel = (job) => job?.salaryRange || job?.salary || 'Salary not listed';

export const roleContextLabel = (role) => {
  const specialization = role?.subDomain?.name;
  const stream = role?.subDomain?.stream?.name;
  return [specialization, stream].filter(Boolean).join(' • ') || 'Career role';
};