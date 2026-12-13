// Lets students install the site on their phone like an app.
export default function manifest() {
  return {
    name: 'BoUdy Academy',
    short_name: 'BoUdy Academy',
    description: 'حصص مصورة لمواد الجامعة مع الـPDF والحلول والمراجعات.',
    id: '/',
    start_url: '/?source=app',
    scope: '/',
    display: 'standalone',
    dir: 'rtl',
    lang: 'ar',
    background_color: '#ffffff',
    theme_color: '#023344',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
