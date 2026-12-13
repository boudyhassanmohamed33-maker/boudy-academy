// Video frame + moving watermark with the student's phone + a click guard over the
// top bar, so the "open on YouTube / Drive" and share buttons can't be pressed.
export default function Player({ src, title, mark }) {
  return (
    <div className="player">
      <iframe src={src} title={title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      <div className="guard" aria-hidden="true" />
      <div className="wm" aria-hidden="true">{mark}</div>
    </div>
  );
}
