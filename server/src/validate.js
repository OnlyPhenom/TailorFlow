// Small helpers that check request input before it reaches the database.
// They throw an HttpError with a message the app can show as it is.
// The database checks the same rules again with constraints and triggers.

// `details` adds fields to the reply next to `error`, for example the id
// of the customer who already has a phone number, so the app can link to it.
export class HttpError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message) => new HttpError(400, message);
export const notFound = (what) => new HttpError(404, `${what} not found.`);

// Names every missing field at once: "Phone and address are required."
// `fields` maps each label to the value sent.
export function requireAll(fields) {
  const missing = Object.entries(fields)
    .filter(([, value]) => !String(value ?? '').trim())
    .map(([label]) => label);
  if (missing.length === 0) return;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}`;
  const sentence = list.charAt(0).toUpperCase() + list.slice(1);
  throw badRequest(`${sentence} ${missing.length === 1 ? 'is' : 'are'} required.`);
}

// Required (or optional) text, trimmed.
export function text(value, label, { required = true, max } = {}) {
  // A number, list or object isn't text, even though String() would turn
  // it into some ("123", "a,b", "[object Object]").
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw badRequest(`${label} must be text.`);
  }
  const trimmed = value === undefined || value === null ? '' : String(value).trim();
  if (!trimmed) {
    if (required) throw badRequest(`${label} is required.`);
    return null;
  }
  if (max && trimmed.length > max) {
    throw badRequest(`${label} must be at most ${max} characters.`);
  }
  return trimmed;
}

// Accepts 0321-4567890, 0321 4567890 or 03214567890; stores 11 digits.
// Only spaces and dashes are taken out: letters or other signs make it
// wrong, not something to throw away ("0321x4567890", "Tel: 03214567890").
export function phone(value, label = 'Phone') {
  const digits = String(value ?? '').replace(/[\s-]/g, '');
  if (!/^03\d{9}$/.test(digits)) {
    throw badRequest(`${label} must be 11 digits starting with 03, like 0321-4567890.`);
  }
  return digits;
}

// A number, or its digits as text (ids in the address are text). Not true,
// [1], '1e0' or '0x1', which Number() would also turn into 1.
export function id(value, label = 'Id') {
  const wholeNumber = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value));
  const number = wholeNumber ? Number(value) : NaN;
  if (!Number.isInteger(number) || number <= 0) {
    throw badRequest(`${label} must be a positive whole number.`);
  }
  return number;
}

export function optionalId(value, label) {
  if (value === undefined || value === null || value === '') return null;
  return id(value, label);
}

export function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) {
    throw badRequest(`${label} must be one of: ${allowed.join(', ')}.`);
  }
  return value;
}

// 'YYYY-MM-DD'
export function date(value, label, { required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${label} is required.`);
    return null;
  }
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
  if (!valid) throw badRequest(`${label} must be a date like 2026-12-10.`);
  return value;
}

export function money(value, label) {
  const number = Number(value);
  if (value === '' || value === null || value === undefined || !Number.isFinite(number) || number < 0) {
    throw badRequest(`${label} must be zero or more.`);
  }
  return Math.round(number * 100) / 100;
}

export function boolean(value, label) {
  if (typeof value !== 'boolean') throw badRequest(`${label} must be true or false.`);
  return value;
}

export function list(value, label) {
  if (!Array.isArray(value)) throw badRequest(`${label} must be a list.`);
  return value;
}

export const ORDER_TYPES = ['new', 'alteration'];
export const PAYMENT_STATUSES = ['unpaid', 'advance', 'paid'];
export const ORDER_STATUSES = ['booked', 'cutting', 'stitching', 'ready', 'delivered', 'cancelled'];
export const GARMENT_STATUSES = ['not_started', 'cutting', 'stitching', 'completed'];
export const WORKER_ROLES = ['cutter', 'stitcher', 'embroiderer', 'finisher'];
export const UNITS = ['in', 'cm'];
