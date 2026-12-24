/* Gestion des notifications push, importée dans le service worker généré
   par Workbox (voir vite.config.ts → workbox.importScripts). */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data && event.data.text ? event.data.text() : '' };
  }
  const title = data.title || 'Treizéro';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/pwa-192.png',
      badge: '/pwa-192.png',
      tag: data.tag,
      renotify: Boolean(data.tag),
      vibrate: [140, 70, 140],
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  const cible = new URL(url, self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      // Une fenêtre déjà sur cette page passe devant. Une autre n'est pas
      // détournée : une saisie peut y être en cours.
      const ouverte = list.find((client) => new URL(client.url).pathname === cible.pathname);
      return ouverte ? ouverte.focus() : self.clients.openWindow(cible.href);
    }),
  );
});
