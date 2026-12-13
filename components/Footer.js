import { Logo } from './Marks';
export default function Footer() {
  return (
    <footer className="band">
      <div className="wrap row">
        <Logo href="/" className="onDark" />
        <div className="small">© {new Date().getFullYear()} BoUdy Academy. All rights reserved.</div>
      </div>
    </footer>
  );
}
