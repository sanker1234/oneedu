const slugify = value => String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');

const isHttpUrl = value => {
    if (typeof value !== 'string' || value.trim() === '') return false;
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
};

const isYouTubeUrl = value => {
    if (!isHttpUrl(value)) return false;
    const host = new URL(value).hostname.toLowerCase();
    return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
};

const paginationOptions = query => {
    const page = Math.max(1, Number.parseInt(query?.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(query?.limit, 10) || 50));
    return { page, limit, skip: (page - 1) * limit };
};

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

module.exports = { escapeRegex, isHttpUrl, isYouTubeUrl, paginationOptions, slugify };
