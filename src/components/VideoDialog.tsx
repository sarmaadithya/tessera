// The two short videos: a quick look at Tessera, and how to see and export the R code behind it.
// They fill the whole window; Full screen hands the playing one to the screen.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const VIDEOS = {
  intro: { title: 'A quick look at Tessera', sub: 'Paste your data, format the graph, read the analysis and export', src: './tessera-intro.mp4', tab: 'Intro' },
  r: { title: 'Reproducible in R', sub: 'See and export the R code behind every graph and every test', src: './tessera-r-code.mp4', tab: 'R code' }
} as const;

export default function VideoDialog({ which = 'intro', onClose }: { which?: keyof typeof VIDEOS; onClose: () => void }) {
  const [cur, setCur] = useState<keyof typeof VIDEOS>(which);
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.fullscreenElement && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const v = VIDEOS[cur];
  return createPortal(
    <div className="video-back" role="dialog" aria-label={v.title}>
      <div className="video-head">
        <b>{v.title}</b>
        <span className="muted small">{v.sub}</span>
        <div className="video-tabs">
          {(Object.keys(VIDEOS) as (keyof typeof VIDEOS)[]).map((k) => <button key={k} className={k === cur ? 'on' : ''} onClick={() => setCur(k)}>{VIDEOS[k].tab}</button>)}
        </div>
        <button onClick={() => { void ref.current?.requestFullscreen?.(); }} title="Play full screen">Full screen</button>
        <button className="close" onClick={onClose} title="Close (Esc)">×</button>
      </div>
      <video key={cur} ref={ref} src={v.src} controls autoPlay playsInline />
    </div>,
    document.body
  );
}
