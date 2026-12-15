import './globals.css';
import WinnerShow from '@/components/WinnerShow';
import InstallApp from '@/components/InstallApp';
import Watermarks from '@/components/Watermarks';
import { getLang } from '@/lib/lang';
import { dirOf } from '@/lib/i18n';
import { LangProvider } from '@/components/LangCtx';
import { sortTracks } from '@/lib/tracks';

const SITE = process.env.NEXT_PUBLIC_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://boudy-academy.vercel.app');

// The link preview (WhatsApp, Facebook, Telegram): the logo, "BoUdy Academy", and only the names of the
// universities and tracks. University names are read at most every 10 minutes; any failure uses the tracks alone.
let namesCache = { at: 0, text: '' };
async function trackNames() {
  if (Date.now() - namesCache.at < 600000 && namesCache.text) return namesCache.text;
  let unis = [];
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key && /^https:/.test(url)) {
      const r = await fetch(`${url}/rest/v1/universities?select=name,short,kind,position&kind=eq.uni&order=position.asc,name.asc`,
        { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(1500), cache: 'no-store' });
      if (r.ok) unis = sortTracks(await r.json()).map((u) => String(u.name || '').trim()).filter(Boolean); // MUST, MTI, then the rest
    }
  } catch { unis = []; }
  // universities first (MUST, MTI, then the rest), then school
  const names = [...new Set([...unis, 'Thanaweya Amma | الثانوية العامة', '3rd Preparatory | الثالث الإعدادي'])];
  const text = names.join(' · ');
  namesCache = { at: Date.now(), text };
  return text;
}

export async function generateMetadata() {
  const description = await trackNames();
  return {
    metadataBase: new URL(SITE),
    title: { default: 'BoUdy Academy', template: '%s | BoUdy Academy' },
    description,
    applicationName: 'BoUdy Academy',
    openGraph: {
      type: 'website', siteName: 'BoUdy Academy', title: 'BoUdy Academy', description, url: '/',
      images: [{ url: '/og.png', width: 1200, height: 630, alt: 'BoUdy Academy' }],
    },
    twitter: { card: 'summary_large_image', title: 'BoUdy Academy', description, images: ['/og.png'] },
    icons: {
      icon: [{ url: '/mark.svg', type: 'image/svg+xml' }, { url: '/icons/favicon-48.png', sizes: '48x48', type: 'image/png' }],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
    },
    appleWebApp: { capable: true, title: 'BoUdy Academy', statusBarStyle: 'default' },
    formatDetection: { telephone: false },
  };
}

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
      <body><LangProvider lang={lang}><Watermarks />{children}<InstallApp /><WinnerShow /></LangProvider></body>
    </html>
  );
}
