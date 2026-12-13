import Link from 'next/link';
import Icon from './Icon';
import { initials } from '@/lib/util';

// a fitting line icon from the course name
export const iconFor = (n) => {
  const s = String(n || '').toLowerCase();
  if (/phys|فيزي/.test(s)) return 'atom';
  if (/chem|كيمي/.test(s)) return 'flask';
  if (/math|calc|algebra|رياض|جبر|تفاضل/.test(s)) return 'calc';
  if (/english|arab|french|german|ital|span|lang|لغة|إنجليز|عربي|فرنس|ألمان/.test(s)) return 'globe';
  if (/bio|أحياء|احياء/.test(s)) return 'flask';
  if (/circuit|electr|control|signal|program|computer|دوائر|حاسب|برمج/.test(s)) return 'grid';
  return 'book';
};

// public address of a course cover picture (the covers folder is public: covers are not secret)
export const coverUrl = (p) => (p && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|webp)$/.test(p)
  ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/covers/${p}` : null);

// A big course card: cover picture on top (or a coloured cover with the course icon), then the name and details.
// badge: shown on the cover (the price); children: the details row under the name.
export default function CourseCard({ s, href, badge, children, external }) {
  const url = coverUrl(s.cover_path);
  const body = (
    <>
      <span className="ccover" style={{ '--cc': s.color || '#023344' }}>
        {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : (
          <span className="cfb" aria-hidden="true">
            <i className="wmk mk" />
            <span className="cfbic"><Icon n={iconFor(`${s.name} ${s.name_en || ''}`)} /></span>
            <b dir="ltr">{initials(s)}</b>
          </span>
        )}
        {badge && <span className="cbadge">{badge}</span>}
      </span>
      <span className="cbody">
        <h3>{s.name}</h3>
        {s.name_en && s.name_en !== s.name && <span className="en">{s.name_en}</span>}
        {children && <span className="meta">{children}</span>}
      </span>
    </>
  );
  if (href && external) return <a href={href} className="ccard" target="_blank" rel="noopener noreferrer">{body}</a>;
  return href ? <Link href={href} className="ccard">{body}</Link> : <div className="ccard">{body}</div>;
}
