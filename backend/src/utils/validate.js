// Small validation helpers (Person B). Anyone can reuse them.
const { badRequest } = require('./errors');

// '2026-12-05' is valid, '2026-02-31' is NOT (MySQL would reject it with a 500)
function isValidDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const isEmail = (s) => typeof s === 'string' && s.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// trims strings, returns '' for anything that is not a string
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// A positive whole number from a URL param or body field, or a 400 error
function parseId(value, label = 'id') {
  const n = Number(value);
  if (value === null || value === '' || typeof value === 'boolean' || !Number.isInteger(n) || n < 1) {
    throw badRequest(`Invalid ${label}`);
  }
  return n;
}

// Optional text field: null / '' -> null, otherwise trimmed text up to `max` characters
function optionalText(value, max, label) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw badRequest(`${label} must be text`);
  const t = value.trim();
  if (t.length > max) throw badRequest(`${label} must be ${max} characters or fewer`);
  return t === '' ? null : t;
}

// Optional image reference: null / '' -> null, otherwise site-relative path, https URL, or resized data URL
function validAvatarUrl(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 250000) {
    throw badRequest('avatar_url is too large');
  }
  if (!/^(\/|https?:\/\/|data:image\/(png|jpeg|jpg|webp);base64,)/.test(raw)) {
    throw badRequest('avatar_url must be an image path, URL or uploaded image');
  }
  return raw;
}

module.exports = { isValidDate, isEmail, str, parseId, optionalText, validAvatarUrl };
