import { useEffect, useRef } from "react";

/** Ambient floating embers + dust for hero surfaces. */
export default function EmberCanvas({ density = 70, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, raf = 0, active = true;
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * DPR; canvas.height = h * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const parts = Array.from({ length: density }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 2 + 0.4,
      vy: -(0.00012 + Math.random() * 0.0005), vx: (Math.random() - 0.5) * 0.00012,
      ph: Math.random() * Math.PI * 2, gold: Math.random() < 0.65,
    }));
    const obs = new IntersectionObserver((e) => { active = e[0].isIntersecting; }, { threshold: 0 });
    obs.observe(canvas);
    const draw = (t) => {
      if (active && w && h) {
        ctx.clearRect(0, 0, w, h);
        for (const p of parts) {
          p.y += p.vy; p.x += p.vx + Math.sin(t * 0.0004 + p.ph) * 0.00008;
          if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
          if (p.x < -0.02) p.x = 1.02; if (p.x > 1.02) p.x = -0.02;
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.001 + p.ph));
          ctx.globalAlpha = tw * 0.8;
          ctx.fillStyle = p.gold ? "#e8b45a" : "#b9a5e8";
          ctx.shadowColor = p.gold ? "rgba(232,180,90,.8)" : "rgba(167,139,250,.8)";
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.shadowBlur = 0;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); obs.disconnect(); };
  }, [density]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
