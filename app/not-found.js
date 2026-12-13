import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="band"><div className="wrap auth">
      <span className="logo"><img src="/logo.svg" alt="BoUdy Academy" /></span>
      <h2 style={{ marginTop: 18 }}>Page not found</h2>
      <Link className="btn" href="/">Home</Link>
    </div></main>
  );
}
