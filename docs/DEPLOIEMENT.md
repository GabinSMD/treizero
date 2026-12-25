# Déployer Treizéro

Le serveur est **mono-conteneur** : l'API Fastify sert aussi le client
construit. Base SQLite sur disque — prévoyez un **volume persistant**.

> ⚠️ HTTPS obligatoire en production : le mode hors-ligne (service worker)
> et l'installation PWA l'exigent. Fly/Render le fournissent d'office ;
> sur VPS, placez un reverse-proxy (Caddy, Traefik, Nginx + certbot).

> 💶 **Hébergement gratuit à vie** : voir [DEPLOIEMENT-ORACLE.md](./DEPLOIEMENT-ORACLE.md)
> (VM Oracle Cloud « Always Free » + Caddy/DuckDNS ou Cloudflare Tunnel,
> script `deploy/setup-oracle.sh` clé en main).

## Variables d'environnement

| Variable     | Rôle                                            |
| ------------ | ----------------------------------------------- |
| `JWT_SECRET` | **À fixer en production** (`openssl rand -hex 32`) — sinon un secret est généré et conservé dans `DATA_DIR`. |
| `BREVO_API_KEY`, `EMAIL_FROM_ADDRESS`, `APP_URL` | Facultatifs, à fixer ensemble : envoient par e-mail le lien « Mot de passe oublié ». `APP_URL` est l'adresse du site (`https://…`). Sans eux, on utilise un code de secours ou un code donné par le responsable du club. |
| `DATA_DIR`   | Dossier persistant (SQLite + secret). Ex. `/data`. |
| `PORT`       | Port HTTP (défaut 8787).                        |

## Une seule adresse

La page de présentation s'affiche à la racine pour un visiteur sans session, le
tableau de bord pour un utilisateur connecté.

Les aperçus de lien demandent des adresses absolues : indiquez la vôtre dans
`client/.env.production`, sur le serveur. Ce fichier n'est pas suivi par git, il
survit donc aux mises à jour, et il est lu **au build** :

```
VITE_SITE_ORIGIN=https://treizero.exemple.fr
```

### Quitter une ancienne adresse sans rien perdre

Un navigateur range les données par adresse : un appareil qui utilisait l'ancien
nom ne retrouverait à la nouvelle ni sa session, ni ses concours du mode invité.
L'application s'en charge si on lui dit d'où elle vient :

```
VITE_SITE_ORIGIN=https://treizero.exemple.fr
VITE_ANCIENNE_ORIGINE=https://app.treizero.exemple.fr
```

Les **deux noms restent servis** par le même serveur et les mêmes fichiers. À
l'ancienne adresse, l'application ouvre une page invisible de la nouvelle
(`reprise.html`), lui confie ce que l'appareil garde, puis y emmène
l'utilisateur, sur le même écran.

| Situation à l'ancienne adresse | Ce qui se passe |
| ------------------------------ | --------------- |
| Compte connecté, ou mode invité | Session, concours et modifications en attente suivent ; aucune reconnexion. |
| Simple visiteur, lien public, QR code | Envoyé à la nouvelle adresse, avec ses réglages (équipe suivie…). |
| Un autre compte est déjà ouvert à la nouvelle adresse | Rien n'est mélangé : l'application s'ouvre à l'ancienne adresse, avec un bandeau. |
| Pas de réseau | L'application s'ouvre à l'ancienne adresse ; le départ se fera la prochaine fois. |
| Icône sur l'écran d'accueil d'un iPhone ou iPad | iOS sépare ses données de celles de Safari : l'application continue ici, un bandeau explique quoi faire. |

Rien n'est effacé à l'ancienne adresse. Les deux noms doivent partager le même
domaine (`exemple.fr`), sinon les navigateurs isolent la page invisible.

À ne pas faire : **rediriger l'ancien nom depuis Caddy ou Cloudflare**. Un
service worker ne se met pas à jour à travers une redirection : les appareils
déjà installés resteraient figés sur leur ancienne version, avec leurs données.

### ⚠ Derrière Cloudflare : le joker TLS ne descend que d'un cran

Si le domaine principal est déjà un sous-domaine (`petanque.exemple.fr` dans une
zone `exemple.fr`), alors le nom de l'application en compte **deux**
(`app.petanque.exemple.fr`) — et le certificat Universal SSL gratuit de
Cloudflare ne le couvre pas. Il ne porte que :

```
DNS:exemple.fr, DNS:*.exemple.fr
```

`*.exemple.fr` s'arrête au premier cran. La poignée de main TLS sur
`app.petanque.exemple.fr` échoue alors avant même d'atteindre Caddy — un
symptôme trompeur, puisque le domaine principal fonctionne. Pour le vérifier :

```bash
echo | openssl s_client -connect <ip-cloudflare>:443 \
  -servername app.petanque.exemple.fr 2>/dev/null \
  | openssl x509 -noout -ext subjectAltName
```

Trois issues, et attendre n'en est pas une :

| Choix | Ce qu'il coûte |
| ----- | -------------- |
| Un nom à **un seul cran** (`concours.exemple.fr`) | Le nom est moins parlant. Gratuit, proxy conservé. |
| **Advanced Certificate Manager** (Cloudflare, payant) | Un abonnement mensuel. Couvre `*.petanque.exemple.fr`, nom et proxy conservés. |
| **Proxy désactivé** sur ce sous-domaine (nuage gris) | Caddy prend un certificat Let's Encrypt, qui gère les deux crans. Mais l'IP d'origine devient publique pour ce nom, et le trafic de l'application ne passe plus par le filtrage de Cloudflare : la limitation de débit du serveur devient la seule barrière devant `/api/auth`. |

## Changer de nom de domaine

Renommer l'enregistrement DNS ne suffit pas : le serveur garde l'ancien nom dans
trois fichiers que git ne suit pas — le `Caddyfile`, le service systemd et
`client/.env.production`. Tant qu'ils ne changent pas, Caddy n'a pas de
certificat pour le nouveau nom (erreur 525 derrière Cloudflare, poignée de main
TLS refusée en accès direct).

Un script fait les trois remplacements, vérifie la configuration de Caddy avant
de la recharger, et garde une copie datée de chaque fichier :

```bash
sudo bash /opt/petanque/app/deploy/renommer-domaine.sh petanque.exemple.fr treizero.exemple.fr
sudo bash /opt/petanque/app/deploy/update.sh
```

Le remplacement porte sur le nom entier : `app.petanque.exemple.fr` devient
`app.treizero.exemple.fr` du même coup. Le second appel reconstruit le client
avec les nouvelles adresses et redémarre le service.

À savoir avant de le faire :

- **Les données locales suivent l'adresse.** Gardez l'ancien nom en service et
  suivez « Quitter une ancienne adresse sans rien perdre », plus haut.
- **Les liens publics et QR codes déjà distribués** pointent vers l'ancien nom.
- **Le piège du joker TLS** décrit plus haut vaut pour le nouveau nom comme pour
  l'ancien.

## Option A — Fly.io (recommandé, région Paris)

```bash
fly launch --no-deploy        # reprend fly.toml (renommez `app` si pris)
fly volumes create petanque_data --size 1 --region cdg
fly secrets set JWT_SECRET=$(openssl rand -hex 32)
fly deploy
```

## Option B — Render

Créez un « Blueprint » depuis le dépôt : `render.yaml` configure le service
Docker, le disque persistant `/data` et génère `JWT_SECRET`.

## Option C — VPS (docker compose)

```bash
echo "JWT_SECRET=$(openssl rand -hex 32)" > .env
docker compose up -d --build
# puis reverse-proxy HTTPS vers 127.0.0.1:8787
```

## Sauvegardes

Sauvegarde à chaud cohérente (VACUUM INTO) avec rétention de 30 copies :

```bash
node scripts/backup-db.mjs /data/petanque.sqlite /data/backups
```

En cron quotidien (3 h du matin) :

```
0 3 * * * node /app/scripts/backup-db.mjs /data/petanque.sqlite /data/backups
```

Restauration : arrêtez le service, remplacez `petanque.sqlite` par la
sauvegarde, redémarrez.

## Durcissement inclus

- Limitation de débit en mémoire : 20 tentatives / 10 min / IP sur
  l'authentification, 120 req/min sur les pages publiques.
- `trustProxy` activé (IP réelle derrière le proxy de la plateforme).
- Jetons JWT signés HS256, mots de passe scrypt salés.
- Les liens publics sont révocables à tout moment depuis l'application.

## Mise à jour

Nouvelle version = nouvelle image : `fly deploy` / redéploiement Render /
`docker compose up -d --build`. La base et le secret vivent dans le volume.
