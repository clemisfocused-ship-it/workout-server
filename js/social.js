/**
 * Amis : petit client Supabase (auth e-mail + mot de passe, REST).
 * Les séances restent locales ; seuls pseudo, photo, citation et totaux sont partagés.
 */

import { SOCIAL_CONFIG } from './config.js';

const STORAGE_KEY = 'workout-social-session';

export function isSocialConfigured() {
  return Boolean(SOCIAL_CONFIG.url && SOCIAL_CONFIG.key);
}

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function writeSession(data) {
  if (!data) {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    user: { id: data.user?.id, email: data.user?.email },
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  return session;
}

export function getSocialUser() {
  return readSession()?.user || null;
}

function friendlyError(status, body) {
  const text = String(body?.msg || body?.message || body?.error_description || body?.error || '').toLowerCase();
  if (text.includes('invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (text.includes('already registered') || text.includes('already been registered')) return 'Cet e-mail a déjà un compte : connecte-toi.';
  if (text.includes('password') && text.includes('characters')) return 'Mot de passe trop court (6 caractères minimum).';
  if (text.includes('email') && text.includes('invalid')) return 'Adresse e-mail invalide.';
  if (text.includes('rate limit')) return 'Trop d’essais, réessaie dans quelques minutes.';
  if (text.includes('not confirmed')) return 'Confirme d’abord ton e-mail (lien reçu par e-mail).';
  if (status === 0) return 'Pas de connexion internet.';
  return body?.msg || body?.message || 'Une erreur est survenue. Réessaie.';
}

async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  let response;
  try {
    response = await fetch(`${SOCIAL_CONFIG.url}${path}`, {
      method,
      headers: {
        apikey: SOCIAL_CONFIG.key,
        Authorization: `Bearer ${token || SOCIAL_CONFIG.key}`,
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(friendlyError(0, {}));
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = new Error(friendlyError(response.status, data));
    error.status = response.status;
    throw error;
  }
  return data;
}

async function validToken() {
  const session = readSession();
  if (!session) throw new Error('Non connecté.');
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  try {
    const data = await request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: { refresh_token: session.refresh_token },
    });
    return writeSession(data).access_token;
  } catch (error) {
    if (error.status === 400 || error.status === 401) writeSession(null);
    throw error;
  }
}

async function authed(path, options = {}) {
  return request(path, { ...options, token: await validToken() });
}

export async function signUp(email, password) {
  const data = await request('/auth/v1/signup', { method: 'POST', body: { email, password } });
  if (data?.access_token) {
    writeSession(data);
    return { signedIn: true };
  }
  return { signedIn: false, needsConfirm: true };
}

export async function signIn(email, password) {
  const data = await request('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email, password },
  });
  writeSession(data);
}

export function signOut() {
  writeSession(null);
}

export async function deleteAccount() {
  await authed('/rest/v1/rpc/delete_my_account', { method: 'POST', body: {} });
  writeSession(null);
}

const PROFILE_FIELDS = 'id,friend_code,name,quote,photo,total_sessions,total_seconds,total_sets';

export async function getMyProfile() {
  const user = getSocialUser();
  const rows = await authed(`/rest/v1/profiles?id=eq.${user.id}&select=${PROFILE_FIELDS}`);
  return rows?.[0] || null;
}

/** Réduit la photo (144 px) pour le partage. */
function shrinkPhoto(dataUrl, target = 144) {
  return new Promise((resolve) => {
    if (!dataUrl) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = target;
      canvas.height = target;
      canvas.getContext('2d').drawImage(img, 0, 0, target, target);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/** Envoie mon profil local + mes totaux à mes amis (aucune séance détaillée). */
export async function syncMyProfile() {
  const user = getSocialUser();
  if (!user) return;
  const [{ getProfile, getAllSessions }, { totalLifetimeStats }] = await Promise.all([
    import('./db.js'),
    import('./domain.js'),
  ]);
  const [profile, sessions] = await Promise.all([getProfile(), getAllSessions()]);
  const totals = totalLifetimeStats(sessions);
  await authed(`/rest/v1/profiles?id=eq.${user.id}`, {
    method: 'PATCH',
    body: {
      name: profile.name || '',
      quote: profile.quote || '',
      photo: await shrinkPhoto(profile.photo),
      total_sessions: totals.sessions,
      total_seconds: Math.round(totals.timeSec),
      total_sets: totals.sets,
      updated_at: new Date().toISOString(),
    },
    headers: { Prefer: 'return=minimal' },
  });
}

/** Mise à jour silencieuse si connecté (après une séance, au démarrage…). */
export async function syncIfSignedIn() {
  if (!isSocialConfigured() || !getSocialUser()) return;
  try {
    await syncMyProfile();
  } catch (error) {
    console.warn('Synchronisation des amis', error);
  }
}

export async function loadFriends() {
  const user = getSocialUser();
  const links = await authed('/rest/v1/friendships?select=id,requester,addressee,status,created_at&order=created_at.desc');
  const ids = [...new Set(links.flatMap((l) => [l.requester, l.addressee]))].filter((id) => id !== user.id);
  const profiles = ids.length
    ? await authed(`/rest/v1/profiles?id=in.(${ids.join(',')})&select=${PROFILE_FIELDS}`)
    : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));
  const entries = links.map((l) => {
    const otherId = l.requester === user.id ? l.addressee : l.requester;
    return { id: l.id, status: l.status, incoming: l.addressee === user.id, profile: byId.get(otherId) || null };
  });
  return {
    friends: entries.filter((e) => e.status === 'accepted'),
    incoming: entries.filter((e) => e.status === 'pending' && e.incoming),
    outgoing: entries.filter((e) => e.status === 'pending' && !e.incoming),
  };
}

export async function requestFriend(code) {
  return authed('/rest/v1/rpc/request_friend', { method: 'POST', body: { code } });
}

export async function acceptFriend(id) {
  await authed(`/rest/v1/friendships?id=eq.${id}`, {
    method: 'PATCH',
    body: { status: 'accepted' },
    headers: { Prefer: 'return=minimal' },
  });
}

export async function removeFriendship(id) {
  await authed(`/rest/v1/friendships?id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
}
