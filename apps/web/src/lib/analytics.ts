import config from '../../analytics.json';

/** Cloudflare Web Analytics token (public by design). Empty = analytics off. */
export const BEACON_TOKEN: string = config.token;
