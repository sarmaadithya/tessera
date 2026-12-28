// The short intro video: entering data, pasting transposed, formatting, brackets, the command bar, export and the analysis.
// It fills the whole window; Full screen hands it to the screen.
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function VideoDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.fullscreenElement && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="video-back" role="dialog" aria-label="A quick look at Tessera">
      <div className="video-head">
        <b>A quick look at Tessera</b>
        <span className="muted small">Paste your data, format the graph, read the analysis and export</span>
        <button onClick={() => { void ref.current?.requestFullscreen?.(); }} title="Play full screen">Full screen</button>
        <button className="close" onClick={onClose} title="Close (Esc)">×</button>
      </div>
      <video ref={ref} src="./tessera-intro.mp4" controls autoPlay playsInline />
    </div>,
    document.body
  );
}
