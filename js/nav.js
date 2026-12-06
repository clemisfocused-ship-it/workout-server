export function parseRoute(hash = window.location.hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  const [name, id] = raw.split('/');
  return { name: name || 'home', id: id || null };
}

export function routeHash(name, id = '') {
  return `#/${name}${id ? `/${encodeURIComponent(id)}` : ''}`;
}

export function navigate(name, id = '', { replace = false } = {}) {
  const hash = routeHash(name, id);
  if (replace) {
    window.history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else if (window.location.hash !== hash) {
    window.location.hash = hash;
  }
}

export function goBack(fallback = 'home') {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    navigate(fallback);
  }
}
