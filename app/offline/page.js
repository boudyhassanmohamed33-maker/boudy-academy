export const metadata = { title: 'Offline' };
export const dynamic = 'force-static';

export default function Offline() {
  return (
    <main className="band"><div className="wrap" style={{ maxWidth: 520, textAlign: 'center', paddingTop: 60 }}>
      <img src="/logo.svg" alt="BoUdy Academy" style={{ width: 140 }} />
      <h2>You are offline</h2>
      <p className="mut">Lessons need an internet connection. Please check your connection and try again.</p>
      <a className="btn" href="/">Try again</a>
    </div></main>
  );
}
