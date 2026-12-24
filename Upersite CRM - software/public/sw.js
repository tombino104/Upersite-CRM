// Service worker del CRM: serve solo a ricevere le notifiche push (nessuna cache, nessun funzionamento offline).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { data = { body: event.data ? event.data.text() : '' } }
  // Numero sull'icona dell'app installata
  if (data.badge && self.navigator.setAppBadge) event.waitUntil(self.navigator.setAppBadge(data.badge).catch(() => {}))
  event.waitUntil(self.registration.showNotification(data.title || 'Upersite CRM', {
    body: data.body || '',
    tag: data.tag || 'upersite',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { url: data.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin))
    if (!open) return self.clients.openWindow(url)
    open.postMessage({ type: 'crm-open', url })
    return open.focus()
  }))
})
