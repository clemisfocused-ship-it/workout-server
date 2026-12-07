# WORKOUT — service de notifications

Ce petit service Node.js envoie les rappels d'entraînement WORKOUT via **Web Push**,
même lorsque l'application est fermée. Il stocke les abonnements et un planning
hebdomadaire (jours + heure + fuseau horaire) pour chaque appareil.

> iOS 16.4 minimum. Sur iPhone, l'application doit être **installée sur l'écran
> d'accueil** depuis Safari. Une notification push ne peut pas fonctionner dans
> un simple onglet Safari.

## 1. Générer les clés VAPID

```bash
cd server
npm install
npm run vapid
```

Conserve la clé **publique** et la clé **privée**. La privée ne doit jamais être
publiée. La publique sera également copiée dans `js/config.js` du front-end.

## 2. Test local

Copie `.env.example` en `.env` puis renseigne :

```dotenv
PORT=3001
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:ton-adresse@example.com
ALLOWED_ORIGINS=http://localhost:4173,http://127.0.0.1:4173
WORKOUT_API_KEY=une-cle-locale
```

Puis lance :

```bash
npm start
curl http://localhost:3001/health
```

Dans un autre terminal, sers l'application depuis la racine du projet :

```bash
python -m http.server 4173
```

Configure ensuite `js/config.js` :

```js
export const PUSH_CONFIG = {
  serverUrl: 'http://localhost:3001',
  vapidPublicKey: 'LA_MEME_CLE_PUBLIQUE',
  apiKey: 'une-cle-locale',
};
```

Ouvre **http://localhost:4173** dans Chrome ou Safari sur ordinateur pour tester
l'interface. Les notifications push réelles sur iPhone nécessitent un déploiement
HTTPS (voir plus bas) : un iPhone ne peut pas joindre `localhost`.

## 3. Persistance des abonnements

Deux modes :

- **Fichier JSON** (par défaut) : `server/data/subscriptions.json`. Parfait en local.
  Sur un hébergement gratuit avec disque éphémère, les abonnements peuvent disparaître
  après un redéploiement ou un redémarrage.
- **Upstash Redis** (recommandé en production) : crée une base gratuite sur
  <https://upstash.com>, puis renseigne :

```dotenv
UPSTASH_REDIS_REST_URL=https://xxxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=xxxx
```

Le serveur utilise alors une clé Redis `workout:subscriptions`. Aucun autre service
n'est nécessaire.

## 4. Déployer le serveur gratuitement sur Render

1. Pousse le projet sur un dépôt GitHub privé ou public.
2. Sur <https://render.com>, crée un **Web Service** relié au dépôt.
3. Renseigne :
   - **Root Directory** : `server`
   - **Runtime** : Node
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Instance Type** : Free (si disponible)
4. Ajoute les variables d'environnement :
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` (`mailto:...`)
   - `ALLOWED_ORIGINS` : l'URL HTTPS exacte du site, par exemple
     `https://mon-workout.netlify.app`
   - `WORKOUT_API_KEY` : une longue chaîne aléatoire
   - `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`
5. Déploie puis vérifie `https://ton-service.onrender.com/health`.
   La réponse doit contenir `"ok": true` et la bonne clé publique VAPID.

### Garder le service réveillé (offre gratuite)

Les offres gratuites mettent souvent les services en veille. Un rappel ne peut pas
partir si le processus dort.

Crée un moniteur gratuit sur <https://cron-job.org> (ou équivalent) :

- URL : `https://ton-service.onrender.com/health`
- Fréquence : toutes les 5 minutes
- Méthode : GET

Le planificateur vérifie les rappels toutes les 30 secondes. Une notification
programmée peut être envoyée avec quelques minutes de retard si le serveur vient
d'être réveillé ; la fenêtre de rattrapage est de 10 minutes. Pour une ponctualité
stricte, utilise un hébergement toujours actif.

## 5. Relier l'application déployée

Modifie `js/config.js` avec l'URL du serveur Render, la clé publique VAPID et la
même clé API, puis redéploie le front-end :

```js
export const PUSH_CONFIG = {
  serverUrl: 'https://ton-service.onrender.com',
  vapidPublicKey: 'B...',
  apiKey: 'la-meme-cle-que-WORKOUT_API_KEY',
};
```

`ALLOWED_ORIGINS` doit correspondre **exactement** à l'origine du site
(`https://...`, sans slash final). Si l'URL change, mets à jour cette variable.

## 6. Activer sur iPhone

1. Ouvre le site dans **Safari**.
2. Partager → « Sur l'écran d'accueil » → Ajouter.
3. Ouvre l'icône WORKOUT.
4. Paramètres → Notifications → active les rappels.
5. Autorise les notifications dans iOS.
6. Choisis les jours et l'heure, puis « Envoyer un test ».

Si le bouton n'apparaît pas, c'est volontaire : l'application affiche que le
service n'est pas configuré au lieu de prétendre que les notifications marchent.

## API

Toutes les routes `POST` exigent l'en-tête `x-api-key` si `WORKOUT_API_KEY` est
défini.

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/health` | État du service, nombre d'abonnements, clé publique VAPID |
| POST | `/api/subscribe` | Crée / met à jour un abonnement et son planning |
| POST | `/api/unsubscribe` | Supprime un abonnement (`endpoint`) |
| POST | `/api/test` | Envoie une notification de test |

Exemple de planning :

```json
{
  "enabled": true,
  "days": [1, 3, 5],
  "time": "18:30",
  "timezone": "Europe/Paris"
}
```

`days` utilise la convention JavaScript : `0` = dimanche, `1` = lundi, …, `6` = samedi.
L'heure est interprétée dans le fuseau IANA fourni par l'application.

## Sécurité

- Les clés VAPID privées et les identifiants Upstash ne doivent jamais être dans le
  dépôt front-end ni dans un fichier public.
- `ALLOWED_ORIGINS` limite les appels navigateur à ton site.
- `WORKOUT_API_KEY` est visible dans le code du client (comme toute clé front-end) :
  elle protège des appels opportunistes, pas d'un attaquant qui inspecte le site.
  Pour un usage strictement personnel, garde l'URL du service et la clé privées.
- Le serveur limite les requêtes à 60 par minute et par IP.
- Le service ne lit aucune donnée d'entraînement : il ne reçoit qu'un abonnement
  push et un planning.

## Dépannage

- **401** : la clé API ne correspond pas entre `js/config.js` et `.env`.
- **403** : l'origine n'est pas dans `ALLOWED_ORIGINS`.
- **502** : le service push du navigateur a refusé l'envoi ; l'abonnement est peut-être
  expiré. Désactive puis réactive les notifications dans l'app.
- **Les rappels arrivent en retard** : le serveur gratuit dormait, ou le téléphone
  était hors ligne / en économie d'énergie. Vérifie le moniteur de réveil.
- **Aucune notification sur iPhone** : app non installée, iOS < 16.4, permission
  refusée, ou `vapidPublicKey` différent de la clé du serveur.
- **Après un redéploiement, plus de rappels** : utilise Upstash Redis ; sinon, réactive
  les notifications dans l'app pour recréer l'abonnement.

## Import de programme (IA)

Route `POST /api/import-program` : `{ data, mimeType }` (PDF ou photo en base64) ou `{ text }`.
Variables : `GEMINI_API_KEY` (clé gratuite sur https://aistudio.google.com/apikey), `GEMINI_MODEL` (facultatif, défaut `gemini-flash-latest`, sinon le Flash le plus récent est choisi).
Limites : 8 imports / heure par IP, 150 / jour.
