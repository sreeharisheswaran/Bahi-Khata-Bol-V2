'use strict';

const { LANGS } = require('./phrases');

class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function check(condition, message, status = 422) {
  if (!condition) throw new AppError(status, message);
}

function object(value) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object.', 400);
  return value;
}

function string(value, label, max, required = true) {
  check(typeof value === 'string' && value.trim().length <= max && (!required || value.trim().length > 0)
    && !/[\u0000-\u001f\u007f]/u.test(value), `Enter a valid ${label} (up to ${max} characters).`);
  return value.trim();
}

function id(value) {
  check(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value), 'Invalid record identifier.');
  return value;
}

function money(value) {
  check(typeof value === 'number' || typeof value === 'string', 'Enter an amount in rupees.');
  const raw = String(value);
  check(/^\d{1,10}(?:\.\d{1,2})?$/.test(raw), 'Use a positive amount with at most two decimal places.');
  const [whole, fraction = ''] = raw.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  check(paise > 0, 'Amount must be greater than zero.');
  return paise;
}

function date(value) {
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), 'Use a calendar date in YYYY-MM-DD format.');
  const d = new Date(value + 'T00:00:00Z');
  check(Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value, 'That calendar date does not exist.');
  return value;
}

function lang(value) {
  check(LANGS.includes(value), 'Choose a supported language.');
  return value;
}

function phone(value) {
  const raw = string(value, 'phone number', 30, false).replace(/[ ()-]/g, '');
  if (!raw) return '';
  if (/^\d{10}$/.test(raw)) return '+91' + raw;
  if (/^91\d{10}$/.test(raw)) return '+' + raw;
  check(/^\+[1-9]\d{7,14}$/.test(raw), 'Use a 10-digit Indian number or include the international dialling code.');
  return raw;
}

function bool(value) { check(typeof value === 'boolean', 'Expected true or false.'); return value; }
function integer(value, label) { check(Number.isSafeInteger(value) && value >= 0, 'Invalid ' + label + '.'); return value; }
function timestamp(value) {
  integer(value, 'timestamp');
  check(value <= 253402300799999, 'Invalid timestamp.');
  return value;
}
function type(value) { check(['payment', 'udhaar'].includes(value), 'Choose credit or payment.'); return value; }
function version(value) { return integer(value, 'revision'); }

module.exports = { AppError, check, object, string, id, money, date, lang, phone, bool, integer, timestamp, type, version };
