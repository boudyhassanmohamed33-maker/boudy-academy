import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireViewer } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { kindName } from '@/lib/util';
import ItemsManager from '@/components/ItemsManager';
import { MaterialEditForm } from '../../ReviewEditForm';

export const dynamic = 'force-dynamic';

export default async function EditMaterial({ params, searchParams }) {
  const { lang, t } = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const { sb, profile } = await requireViewer();
  const looker = profile.role === 'manager';
  const { data: m } = await sb.from('materials').select('*, subjects(id, name)').eq('id', id).maybeSingle();
  if (!m || !(looker || (await canManage(sb, m.subject_id)))) notFound();
  const { data: items } = await sb.from('content_items').select('id, kind, title, file_path, position, content_item_links(url)').eq('material_id', id).order('position').order('created_at');
  const list = (items || []).map((x) => ({ id: x.id, kind: x.kind, title: x.title, file_path: x.file_path, has_link: !!(x.content_item_links?.url || x.content_item_links?.[0]?.url) }));
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={`/staff/subjects/${m.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {m.subjects?.name}</Link>
      <h2>{kindName(m.kind, lang)}: {m.title}</h2>
      {sp?.ok === 'new' && <p className="okmsg">{t('Saved. You can add more files and videos below at any time.', 'تم الحفظ. يمكنك إضافة ملفات وفيديوهات أخرى بالأسفل في أي وقت.')}</p>}
      <div className="two">
        {!looker ? <MaterialEditForm m={m} /> : <div className="panel"><p className="mut">{t('View only.', 'للاطلاع فقط.')}</p></div>}
        <ItemsManager parentType="material" parentId={m.id} folder={m.subject_id} items={list} readOnly={looker} upload={profile.role === 'admin'} />
      </div>
    </div></div>
  );
}
