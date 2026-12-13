import './globals.css';
import InstallApp from '@/components/InstallApp';

export const metadata = {
  title: { default: 'BoUdy Academy', template: '%s | BoUdy Academy' },
  description: 'حصص مصورة لمواد الجامعة مع الـPDF والحلول والمراجعات، واسأل سؤالك.',
  applicationName: 'BoUdy Academy',
  icons: {
    icon: [{ url: '/mark.svg', type: 'image/svg+xml' }, { url: '/icons/favicon-48.png', sizes: '48x48', type: 'image/png' }],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  appleWebApp: { capable: true, title: 'BoUdy Academy', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport = {
  themeColor: '#023344',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}<InstallApp /></body>
    </html>
  );
}
