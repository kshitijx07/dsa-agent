import React, { useEffect, useRef } from 'react';

export default function Pinecone3DCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationFrameId;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    // Pinecone Cosmic Vector Particles & 3D Orbital Radar
    const particleCount = 65;
    const isDark = true; // Designed primarily around Pinecone deep dark experience

    const particles = Array.from({ length: particleCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: Math.random() * 1.8 + 0.5,
      alpha: Math.random() * 0.7 + 0.2,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3,
    }));

    // 3D Orbital Nodes (Right side Radar Sphere like Pinecone homepage)
    const nodeCount = 16;
    const nodes = Array.from({ length: nodeCount }, (_, i) => ({
      angle: (i / nodeCount) * Math.PI * 2,
      radius: 120 + (i % 3) * 35,
      speed: 0.008 + (i % 2) * 0.004,
      size: 4 + (i % 3) * 2,
    }));

    let radarAngle = 0;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      const darkTheme = document.documentElement.classList.contains('dark');
      const radarCenterX = width > 1024 ? width * 0.82 : width * 0.5;
      const radarCenterY = height * 0.42;

      // 1. Draw Starfield Particles
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < 0) p.x = width;
        if (p.x > width) p.x = 0;
        if (p.y < 0) p.y = height;
        if (p.y > height) p.y = 0;

        ctx.fillStyle = darkTheme
          ? `rgba(59, 130, 246, ${p.alpha * 0.6})`
          : `rgba(37, 99, 235, ${p.alpha * 0.4})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      });

      // 2. Draw Pinecone 3D Vector Radar Orbital Rings
      radarAngle += 0.006;

      const ringRadii = [80, 140, 200, 260];
      ringRadii.forEach((r, idx) => {
        ctx.strokeStyle = darkTheme
          ? `rgba(37, 99, 235, ${0.12 + idx * 0.03})`
          : `rgba(37, 99, 235, ${0.08 + idx * 0.02})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(radarCenterX, radarCenterY, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Radar Sweep Line
      ctx.save();
      ctx.translate(radarCenterX, radarCenterY);
      ctx.rotate(radarAngle);
      
      const sweepGradient = ctx.createLinearGradient(0, 0, 260, 0);
      sweepGradient.addColorStop(0, darkTheme ? 'rgba(59, 130, 246, 0.4)' : 'rgba(37, 99, 235, 0.3)');
      sweepGradient.addColorStop(1, 'rgba(59, 130, 246, 0)');

      ctx.fillStyle = sweepGradient;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 260, 0, Math.PI / 4);
      ctx.lineTo(0, 0);
      ctx.fill();
      ctx.restore();

      // Draw Vector Nodes orbiting in 3D
      nodes.forEach((node) => {
        node.angle += node.speed;
        const nx = radarCenterX + Math.cos(node.angle) * node.radius;
        const ny = radarCenterY + Math.sin(node.angle) * (node.radius * 0.6); // 3D tilt perspective

        // Node Glow
        const glowGradient = ctx.createRadialGradient(nx, ny, 0, nx, ny, node.size * 3);
        glowGradient.addColorStop(0, 'rgba(59, 130, 246, 0.8)');
        glowGradient.addColorStop(1, 'rgba(59, 130, 246, 0)');

        ctx.fillStyle = glowGradient;
        ctx.beginPath();
        ctx.arc(nx, ny, node.size * 3, 0, Math.PI * 2);
        ctx.fill();

        // Node Core
        ctx.fillStyle = '#60a5fa';
        ctx.beginPath();
        ctx.arc(nx, ny, node.size, 0, Math.PI * 2);
        ctx.fill();

        // Connect nearby nodes with vector lines
        nodes.forEach((node2) => {
          const nx2 = radarCenterX + Math.cos(node2.angle) * node2.radius;
          const ny2 = radarCenterY + Math.sin(node2.angle) * (node2.radius * 0.6);
          const dist = Math.hypot(nx - nx2, ny - ny2);

          if (dist < 110) {
            ctx.strokeStyle = `rgba(96, 165, 250, ${(1 - dist / 110) * 0.25})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(nx, ny);
            ctx.lineTo(nx2, ny2);
            ctx.stroke();
          }
        });
      });

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-0 opacity-80"
    />
  );
}
