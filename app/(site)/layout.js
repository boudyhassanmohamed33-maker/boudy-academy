import SiteHeader from '@/components/SiteHeader';
import Footer from '@/components/Footer';

export default function SiteLayout({ children }) {
  return (<><SiteHeader /><main>{children}</main><Footer /></>);
}
