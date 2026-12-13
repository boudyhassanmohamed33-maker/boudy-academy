export const metadata = { title: 'مفيش إنترنت' };
export const dynamic = 'force-static';

export default function Offline() {
  return (
    <main className="band"><div className="wrap" style={{ maxWidth: 520, textAlign: 'center', paddingTop: 60 }}>
      <img src="/logo.svg" alt="BoUdy Academy" style={{ width: 140 }} />
      <h2>مفيش إنترنت دلوقتي</h2>
      <p className="mut">الحصص محتاجة إنترنت علشان تشتغل. اتأكد من الواي فاي أو الباقة وجرّب تاني.</p>
      <a className="btn" href="/">جرّب تاني</a>
    </div></main>
  );
}
