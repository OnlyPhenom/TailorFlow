// How values are shown on screen.

// '03214567890' → '0321-4567890'. Anything else is shown as it is.
export function formatPhone(phone) {
  if (!phone || !/^\d{11}$/.test(phone)) return phone ?? '';
  return `${phone.slice(0, 4)}-${phone.slice(4)}`;
}

// A phone typed as 03214567890 or 0321-4567890 (spaces around it are fine).
export function isPhone(text) {
  return /^03\d{2}-?\d{7}$/.test(String(text ?? '').trim());
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-12-05' → '5 Dec 2026'. Read from the text, so time zones can't shift it.
export function formatDate(date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
  if (!match) return date ?? '';
  const [, year, month, day] = match;
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}
