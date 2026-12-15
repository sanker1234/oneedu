export const getStreamId = (stream) => {
  if (!stream) return null;
  if (typeof stream === 'string') return stream;

  const id = stream._id ?? stream.id ?? stream;
  if (typeof id === 'string') return id;
  if (typeof id?.toHexString === 'function') return id.toHexString();
  return null;
};

export const normalizeUser = (user) => (
  user ? { ...user, stream: getStreamId(user.stream) } : user
);
