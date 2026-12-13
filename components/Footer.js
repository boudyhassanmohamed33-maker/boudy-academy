import { Wm } from './Marks';
export default function Footer() {
  return (
    <footer className="band wz">
      <Wm kind="tile" style={{ color: '#fff', opacity: 0.04 }} />
      <div className="wrap row">
        <span className="logo"><img src="/logo.svg" alt="BoUdy Academy" /></span>
        <div className="small">© {new Date().getFullYear()} BoUdy Academy. كل الحقوق محفوظة.</div>
      </div>
    </footer>
  );
}
