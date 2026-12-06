/**
 * Configuration WORKOUT.
 * Remplir PUSH_CONFIG après avoir déployé le petit serveur du dossier /server.
 * Tant que ces valeurs sont vides, l'app l'indique clairement : aucun faux
 * réglage « notifications activées » n'est affiché.
 */

export const APP_VERSION = '1.0.0';
export const APP_NAME = 'WORKOUT';

export const PUSH_CONFIG = {
  // Exemple : 'https://workout-push.onrender.com'
  serverUrl: 'https://workout-server-rueq.onrender.com',
  // Clé publique VAPID (commence par « B »)
  vapidPublicKey: 'BKWbI96lp_CWwGEbXMeYKu3P92_TPXBMfsNaOy-um_xRYWpz-l8HtTtCkA8YEZ7LjxDqDEp68Nl_GmVAF3EWYXc',
  // Facultatif : si une clé API est définie côté serveur.
  apiKey: 'aa053d7ec7522fd1b4862371a65cd93c4dae',
};

// Système d'amis (Supabase). La clé « publishable » est faite pour être publique.
export const SOCIAL_CONFIG = {
  url: 'https://zjjfvifvxlybouwtpxqq.supabase.co',
  key: 'sb_publishable_ulZ2u7F4sXcltN91pItmlw_Svs53cFf',
};
