// Tar imot varsler. Lagrer ingenting.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {}; try { d = e.data.json(); } catch { /* uten innhold viser vi fortsatt noe */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.tittel || "Jajumi", { body: d.tekst || "Det er kommet noe nytt.", icon: "/ikon-192.png", badge: "/ikon-192.png", data: { lenke: d.lenke || "/app" } }),
    self.clients.matchAll({ type: "window" }).then((v) => v.forEach((c) => c.postMessage("nytt"))),
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((v) =>
    v.length ? v[0].focus().then((c) => c.postMessage("nytt")) : self.clients.openWindow(e.notification.data.lenke)));
});
