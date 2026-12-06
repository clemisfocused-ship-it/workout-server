import { avatarHtml } from '../profile.js';
import { compactDuration } from '../format.js';
import { goBack } from '../nav.js';
import {
  acceptFriend,
  deleteAccount,
  getMyProfile,
  getSocialUser,
  isSocialConfigured,
  loadFriends,
  removeFriendship,
  requestFriend,
  signIn,
  signOut,
  signUp,
  syncMyProfile,
} from '../social.js';
import { confirmDialog, escapeHtml, icon, toast } from '../ui.js';

const REQUEST_MESSAGES = {
  sent: ['Demande envoyée.', 'success'],
  accepted: ['Vous êtes maintenant amis !', 'success'],
  not_found: ['Aucun profil avec ce code.', 'error'],
  self: ['C’est ton propre code 😉', 'error'],
  already_friends: ['Vous êtes déjà amis.', 'info'],
  already_requested: ['Demande déjà envoyée.', 'info'],
};

function head() {
  return `<header class="cv-plan-head">
    <button type="button" class="cv-icon-plain" data-back aria-label="Retour">${icon('arrowLeft', { size: 26, strokeWidth: 2.2 })}</button>
    <h1>Amis</h1>
  </header>`;
}

function authCard(state) {
  const signup = state.mode === 'signup';
  return `<section class="cv-plan-card">
    <div class="cv-plan-card-head"><h2>${signup ? 'Créer un compte' : 'Se connecter'}</h2></div>
    <p class="cv-plan-note" style="margin:0 0 14px">Un compte sert uniquement à retrouver tes amis. Tes séances restent sur ton téléphone : seuls ton pseudo, ta photo, ta citation et tes totaux sont partagés avec tes amis.</p>
    <form class="cv-friend-form" data-auth-form>
      <input class="input" type="email" name="email" placeholder="E-mail" autocomplete="email" inputmode="email" required />
      <input class="input" type="password" name="password" placeholder="Mot de passe (6 caractères min.)" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="6" required />
      ${state.error ? `<p class="cv-friend-error">${escapeHtml(state.error)}</p>` : ''}
      ${state.info ? `<p class="cv-plan-note">${escapeHtml(state.info)}</p>` : ''}
      <button type="submit" class="button button-primary button-block" ${state.busy ? 'disabled' : ''}>${state.busy ? 'Un instant…' : signup ? 'Créer mon compte' : 'Me connecter'}</button>
    </form>
    <button type="button" class="text-button cv-friend-switch" data-toggle-mode>${signup ? 'J’ai déjà un compte' : 'Pas de compte ? En créer un'}</button>
  </section>`;
}

function statLine(p) {
  const n = p.total_sessions || 0;
  return `${n} séance${n > 1 ? 's' : ''} · ${p.total_seconds ? compactDuration(p.total_seconds) : '0min'}`;
}

function friendRow(entry, actions = '') {
  const p = entry.profile || { name: '', quote: '', photo: null };
  return `<div class="cv-friend">
    ${avatarHtml({ name: p.name, photo: p.photo }, 52)}
    <div class="cv-friend-main">
      <strong>${escapeHtml(p.name || 'Ami sans pseudo')}</strong>
      ${p.quote ? `<span class="cv-friend-quote">« ${escapeHtml(p.quote)} »</span>` : ''}
      ${entry.status === 'accepted' ? `<span class="cv-friend-stats">${escapeHtml(statLine(p))}</span>` : ''}
    </div>
    ${actions}
  </div>`;
}

function signedInHtml(state) {
  const me = state.me;
  const { friends, incoming, outgoing } = state.lists;
  return `
    <section class="cv-plan-card cv-friend-me">
      ${avatarHtml({ name: me.name, photo: me.photo }, 64)}
      <div class="cv-friend-main">
        <strong>${escapeHtml(me.name || 'Mon profil')}</strong>
        <span class="cv-friend-quote">Mon code ami</span>
        <button type="button" class="cv-friend-code" data-copy-code aria-label="Copier mon code ami">${escapeHtml(me.friend_code)} ${icon('share', { size: 15 })}</button>
      </div>
    </section>
    <section class="cv-plan-card">
      <div class="cv-plan-card-head"><h2>Ajouter un ami</h2></div>
      <form class="cv-friend-add" data-add-form>
        <input class="input" name="code" placeholder="Son code ami" maxlength="6" autocapitalize="characters" autocomplete="off" required />
        <button type="submit" class="button button-primary" ${state.busy ? 'disabled' : ''}>Ajouter</button>
      </form>
    </section>
    ${
      incoming.length
        ? `<section class="cv-plan-card"><div class="cv-plan-card-head"><h2>Demandes reçues</h2></div>${incoming
            .map((e) =>
              friendRow(
                e,
                `<div class="cv-friend-actions"><button type="button" class="button button-primary button-small" data-accept="${e.id}">Accepter</button><button type="button" class="cv-plan-remove" data-remove="${e.id}" aria-label="Refuser">${icon('x', { size: 16 })}</button></div>`,
              ),
            )
            .join('')}</section>`
        : ''
    }
    <section class="cv-plan-card">
      <div class="cv-plan-card-head"><h2>Mes amis</h2><span>${friends.length}</span></div>
      ${
        friends.length
          ? friends
              .map((e) => friendRow(e, `<button type="button" class="cv-plan-remove" data-unfriend="${e.id}" aria-label="Retirer cet ami">${icon('x', { size: 16 })}</button>`))
              .join('')
          : '<p class="cv-plan-note" style="margin:0">Aucun ami pour l’instant. Échange ton code avec quelqu’un pour commencer.</p>'
      }
    </section>
    ${
      outgoing.length
        ? `<section class="cv-plan-card"><div class="cv-plan-card-head"><h2>En attente</h2></div>${outgoing
            .map((e) => friendRow(e, `<button type="button" class="cv-plan-remove" data-remove="${e.id}" aria-label="Annuler la demande">${icon('x', { size: 16 })}</button>`))
            .join('')}</section>`
        : ''
    }
    <p class="cv-plan-note">Connecté : ${escapeHtml(getSocialUser()?.email || '')}. Tes totaux sont mis à jour après chaque séance.</p>
    <div class="cv-friend-footer">
      <button type="button" class="button button-secondary button-small" data-refresh>${icon('rotateCw', { size: 15 })} Actualiser</button>
      <button type="button" class="button button-secondary button-small" data-signout>Se déconnecter</button>
      <button type="button" class="text-button cv-friend-delete" data-delete-account>Supprimer mon compte</button>
    </div>`;
}

function pageHtml(state) {
  let body;
  if (!isSocialConfigured()) {
    body = '<section class="cv-plan-card"><p class="cv-plan-note" style="margin:0">Le système d’amis n’est pas encore configuré.</p></section>';
  } else if (!getSocialUser()) {
    body = authCard(state);
  } else if (state.loading) {
    body = '<section class="cv-plan-card"><p class="cv-plan-note" style="margin:0">Chargement…</p></section>';
  } else if (state.loadError) {
    body = `<section class="cv-plan-card"><p class="cv-friend-error">${escapeHtml(state.loadError)}</p><button type="button" class="button button-secondary button-small" data-refresh>Réessayer</button></section>`;
  } else {
    body = signedInHtml(state);
  }
  return `<section class="page-enter cv-planning cv-friends">${head()}${body}</section>`;
}

export async function renderFriends() {
  const state = { mode: 'signin', busy: false, error: '', info: '', loading: false, loadError: '', me: null, lists: null };

  return {
    html: pageHtml(state),
    mount(view) {
      const controller = new AbortController();
      const { signal } = controller;

      const refresh = () => {
        view.innerHTML = pageHtml(state);
      };

      async function load() {
        if (!getSocialUser()) return refresh();
        state.loading = true;
        state.loadError = '';
        refresh();
        try {
          await syncMyProfile();
          [state.me, state.lists] = await Promise.all([getMyProfile(), loadFriends()]);
          if (!state.me) throw new Error('Profil introuvable : le script SQL a-t-il bien été exécuté ?');
        } catch (error) {
          state.loadError = error.message;
        }
        state.loading = false;
        refresh();
      }

      async function run(action, success) {
        try {
          const result = await action();
          if (success) toast(success, { tone: 'success' });
          return result;
        } catch (error) {
          toast(error.message, { tone: 'error' });
          return null;
        }
      }

      view.addEventListener(
        'submit',
        async (event) => {
          event.preventDefault();
          const form = event.target;
          if (form.matches('[data-auth-form]')) {
            const email = form.email.value.trim();
            const password = form.password.value;
            state.busy = true;
            state.error = '';
            state.info = '';
            try {
              if (state.mode === 'signup') {
                const result = await signUp(email, password);
                if (result.needsConfirm) {
                  state.info = 'Compte créé. Confirme ton e-mail (lien reçu), puis connecte-toi.';
                  state.mode = 'signin';
                }
              } else {
                await signIn(email, password);
              }
            } catch (error) {
              state.error = error.message;
            }
            state.busy = false;
            if (getSocialUser()) await load();
            else refresh();
          } else if (form.matches('[data-add-form]')) {
            const code = form.code.value.trim();
            if (!code) return;
            const result = await run(() => requestFriend(code));
            if (result) {
              const [message, tone] = REQUEST_MESSAGES[result] || ['Fait.', 'info'];
              toast(message, { tone });
              form.reset();
              state.lists = await loadFriends().catch(() => state.lists);
              refresh();
            }
          }
        },
        { signal },
      );

      view.addEventListener(
        'click',
        async (event) => {
          const target = event.target.closest('button');
          if (!target) return;
          if (target.matches('[data-back]')) goBack('settings');
          else if (target.matches('[data-toggle-mode]')) {
            state.mode = state.mode === 'signup' ? 'signin' : 'signup';
            state.error = '';
            state.info = '';
            refresh();
          } else if (target.matches('[data-refresh]')) load();
          else if (target.matches('[data-copy-code]')) {
            try {
              await navigator.clipboard.writeText(state.me.friend_code);
              toast('Code copié.', { tone: 'success' });
            } catch {
              toast(`Ton code : ${state.me.friend_code}`, { tone: 'info' });
            }
          } else if (target.dataset.accept) {
            await run(() => acceptFriend(target.dataset.accept), 'Ami ajouté !');
            state.lists = await loadFriends().catch(() => state.lists);
            refresh();
          } else if (target.dataset.remove) {
            await run(() => removeFriendship(target.dataset.remove));
            state.lists = await loadFriends().catch(() => state.lists);
            refresh();
          } else if (target.dataset.unfriend) {
            const ok = await confirmDialog({
              title: 'Retirer cet ami ?',
              message: 'Vous ne verrez plus vos profils respectifs.',
              confirmLabel: 'Retirer',
              cancelLabel: 'Annuler',
              danger: true,
              iconName: 'x',
            });
            if (!ok) return;
            await run(() => removeFriendship(target.dataset.unfriend));
            state.lists = await loadFriends().catch(() => state.lists);
            refresh();
          } else if (target.matches('[data-signout]')) {
            signOut();
            state.me = null;
            refresh();
          } else if (target.matches('[data-delete-account]')) {
            const ok = await confirmDialog({
              title: 'Supprimer ton compte ?',
              message: 'Ton profil partagé et tes liens d’amitié seront effacés. Tes séances sur ce téléphone ne sont pas touchées.',
              confirmLabel: 'Supprimer',
              cancelLabel: 'Annuler',
              danger: true,
              iconName: 'trash',
            });
            if (!ok) return;
            const done = await run(() => deleteAccount(), 'Compte supprimé.');
            if (done !== null) {
              state.me = null;
              refresh();
            }
          }
        },
        { signal },
      );

      if (getSocialUser()) load();
      return () => controller.abort();
    },
  };
}
