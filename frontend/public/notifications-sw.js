self.addEventListener('push', event => {
  let data;
  try { data = event.data.json(); } catch { data = { title: 'Bitpanda Dashboard', body: 'Eine Wertgrenze wurde erreicht.' }; }
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, tag: data.tag, icon: '/app-icon.png', data: { url: '/#settings' } }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) { await existing.navigate('/#settings'); return existing.focus(); }
    return clients.openWindow('/#settings');
  })());
});
