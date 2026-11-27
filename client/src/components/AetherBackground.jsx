import { useEffect, useRef } from 'react';

// Animated particle network (from the "Aether Flow" hero in /heros), used behind the login card.
export default function AetherBackground() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mouse = { x: null, y: null, radius: 200 };
    let particles = [];
    let frame;

    class Particle {
      constructor(x, y, dx, dy, size) { Object.assign(this, { x, y, dx, dy, size }); }
      update() {
        if (this.x > canvas.width || this.x < 0) this.dx = -this.dx;
        if (this.y > canvas.height || this.y < 0) this.dy = -this.dy;
        if (mouse.x !== null) {
          const mx = mouse.x - this.x, my = mouse.y - this.y;
          const dist = Math.sqrt(mx * mx + my * my);
          if (dist < mouse.radius + this.size) {
            const force = (mouse.radius - dist) / mouse.radius;
            this.x -= (mx / (dist || 1)) * force * 5;
            this.y -= (my / (dist || 1)) * force * 5;
          }
        }
        this.x += this.dx;
        this.y += this.dy;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(191, 128, 255, 0.8)';
        ctx.fill();
      }
    }

    function init() {
      particles = [];
      const count = Math.min(220, Math.round((canvas.width * canvas.height) / 9000));
      for (let i = 0; i < count; i++) {
        const size = Math.random() * 2 + 1;
        particles.push(new Particle(
          Math.random() * (canvas.width - size * 4) + size * 2,
          Math.random() * (canvas.height - size * 4) + size * 2,
          Math.random() * 0.4 - 0.2,
          Math.random() * 0.4 - 0.2,
          size,
        ));
      }
    }

    function connect() {
      const limit = (canvas.width / 7) * (canvas.height / 7);
      for (let a = 0; a < particles.length; a++) {
        for (let b = a; b < particles.length; b++) {
          const dx = particles[a].x - particles[b].x, dy = particles[a].y - particles[b].y;
          const d = dx * dx + dy * dy;
          if (d >= limit) continue;
          const opacity = 1 - d / 20000;
          if (opacity <= 0) continue;
          const nearMouse = mouse.x !== null && Math.hypot(particles[a].x - mouse.x, particles[a].y - mouse.y) < mouse.radius;
          ctx.strokeStyle = nearMouse ? `rgba(255,255,255,${opacity})` : `rgba(200,150,255,${opacity})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(particles[a].x, particles[a].y);
          ctx.lineTo(particles[b].x, particles[b].y);
          ctx.stroke();
        }
      }
    }

    function draw() {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => p.update());
      connect();
    }
    function animate() { frame = requestAnimationFrame(animate); draw(); }

    function resize() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; init(); if (reduceMotion) draw(); }
    const onMove = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; };
    const onOut = () => { mouse.x = null; mouse.y = null; };

    resize();
    window.addEventListener('resize', resize);
    if (!reduceMotion) {
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseout', onOut);
      animate();
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseout', onOut);
    };
  }, []);

  return <canvas ref={canvasRef} className="aether-bg" aria-hidden="true" />;
}
