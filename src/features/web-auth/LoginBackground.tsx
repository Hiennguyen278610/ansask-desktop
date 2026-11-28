import { useEffect, useRef } from 'react';
import './login-background.css';

export function LoginBackground() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const animate = window.matchMedia('(min-width: 861px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let revision = 0;
    let stop: (() => void) | undefined;

    function update() {
      const current = ++revision;
      stop?.();
      stop = undefined;
      if (!animate.matches || !element) return;
      void import('./login-scene.mjs').then(({ startLoginScene }) => {
        if (current !== revision) return;
        stop = startLoginScene(element);
      }).catch(() => {
        // Keep the static background if the optional scene cannot load.
      });
    }

    update();
    animate.addEventListener('change', update);
    return () => {
      revision++;
      stop?.();
      animate.removeEventListener('change', update);
    };
  }, []);

  return (
    <div aria-hidden="true" className="login-background">
      <span className="login-background__brand">AnsAsk</span>
      <canvas ref={canvas} className="login-background__canvas" />
    </div>
  );
}
