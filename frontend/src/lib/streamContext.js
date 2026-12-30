const decodeSegment = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const getRouteStreamSlug = (pathname = '', search = '') => {
  const streamMatch = /^\/streams\/([^/]+)(?:\/|$)/.exec(pathname);
  if (streamMatch) return decodeSegment(streamMatch[1]);

  if (/^\/learn(?:\/|$)/.test(pathname)) {
    const stream = new URLSearchParams(search).get('stream');
    return stream ? stream.trim() : '';
  }

  return '';
};
