const HOME_URL = 'https://www.xinpianchang.com/';

function normalizeUrl(input) {
  const value = String(input || '').trim();
  if (!value) {
    return HOME_URL;
  }
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  return `https://${value}`;
}

function getPopupNavigationTarget(input) {
  const value = String(input || '').trim();
  if (!value) {
    return null;
  }

  try {
    const parsed = new URL(value, HOME_URL);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

module.exports = {
  HOME_URL,
  getPopupNavigationTarget,
  normalizeUrl
};
