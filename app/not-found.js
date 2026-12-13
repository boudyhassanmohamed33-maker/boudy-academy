import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="band"><div className="wrap auth">
      <span className="logo"><img src="/logo.svg" alt="BoUdy Academy" /></span>
      <h2 style={{ marginTop: 18 }}>الصفحة دي مش موجودة</h2>
      <Link className="btn" href="/">الرئيسية</Link>
    </div></main>
  );
}
