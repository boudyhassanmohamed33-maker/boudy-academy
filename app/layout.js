import './globals.css';
import InstallApp from '@/components/InstallApp';
import Watermarks from '@/components/Watermarks';
import { getLang } from '@/lib/lang';
import { dirOf } from '@/lib/i18n';
import { LangProvider } from '@/components/LangCtx';

export const metadata = {
  title: { default: 'BoUdy Academy', template: '%s | BoUdy Academy' },
  description: 'Recorded lessons for Thanaweya Amma and university courses, with notes, solutions, revisions and direct questions to the team.',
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

export default async function RootLayout({ children }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('ba-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}" }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Poppins:wght@600;700;800&family=Cairo:wght@400;600;700&display=swap" rel="stylesheet" />
      </head>
      <body><LangProvider lang={lang}><Watermarks />{children}<InstallApp /></LangProvider></body>
    </html>
  );
}
