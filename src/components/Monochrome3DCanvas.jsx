import React, { useEffect, useRef } from 'react';

export default function Monochrome3DCanvas() {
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

    // Create 3D Bold Geometric Polyhedron & Cube Artifacts
    const objects = Array.from({ length: 22 }, () => ({
      x: (Math.random() - 0.5) * width * 1.1,
      y: (Math.random() - 0.5) * height * 1.1,
      z: Math.random() * 550 + 80,
      size: Math.random() * 45 + 30,
      rotX: Math.random() * Math.PI * 2,
      rotY: Math.random() * Math.PI * 2,
      rotZ: Math.random() * Math.PI * 2,
      vRotX: (Math.random() - 0.5) * 0.025,
      vRotY: (Math.random() - 0.5) * 0.025,
      type: Math.floor(Math.random() * 3), // 0: Cube, 1: Octahedron, 2: Complexity Tag
      label: ['O(1)', 'O(N log N)', 'O(V+E)', 'BST', 'DP', 'LANGGRAPH', '768-DIM'][Math.floor(Math.random() * 7)],
    }));

    let globalTime = 0;

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const fov = 400;
      globalTime += 0.012;

      const isDark = document.documentElement.classList.contains('dark');
      const strokeStyle = isDark ? 'rgba(255, 255, 255, 0.7)' : 'rgba(0, 0, 0, 0.65)';
      const fillStyle = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)';
      const textStyle = isDark ? 'rgba(255, 255, 255, 0.85)' : 'rgba(0, 0, 0, 0.8)';
      const nodeFill = isDark ? '#ffffff' : '#000000';

      objects.forEach((obj) => {
        obj.rotX += obj.vRotX;
        obj.rotY += obj.vRotY;
        obj.z -= 0.35;
        if (obj.z < 60) obj.z = 650;

        const scale = fov / (fov + obj.z);
        const x2d = cx + obj.x * scale;
        const y2d = cy + (obj.y + Math.sin(globalTime + obj.x * 0.01) * 20) * scale;

        if (x2d >= -100 && x2d <= width + 100 && y2d >= -100 && y2d <= height + 100) {
          const s = obj.size * scale;
          ctx.lineWidth = Math.max(1.5, 2.5 * scale);
          ctx.strokeStyle = strokeStyle;
          ctx.fillStyle = fillStyle;

          if (obj.type === 0) {
            // Draw 3D Shaded Rotating Wireframe Cube
            ctx.save();
            ctx.translate(x2d, y2d);
            ctx.rotate(obj.rotX);

            ctx.beginPath();
            ctx.rect(-s / 2, -s / 2, s, s);
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.rect(-s / 4, -s / 4, s, s);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(-s / 2, -s / 2); ctx.lineTo(-s / 4, -s / 4);
            ctx.moveTo(s / 2, -s / 2); ctx.lineTo(s / 4, -s / 4);
            ctx.moveTo(-s / 2, s / 2); ctx.lineTo(-s / 4, s / 4);
            ctx.moveTo(s / 2, s / 2); ctx.lineTo(s / 4, s / 4);
            ctx.stroke();
            ctx.restore();
          } else if (obj.type === 1) {
            // Draw 3D Shaded Rotating Wireframe Octahedron
            ctx.save();
            ctx.translate(x2d, y2d);
            ctx.rotate(obj.rotY);

            ctx.beginPath();
            ctx.moveTo(0, -s);
            ctx.lineTo(s * 0.8, 0);
            ctx.lineTo(0, s);
            ctx.lineTo(-s * 0.8, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(-s * 0.8, 0);
            ctx.lineTo(0, -s * 0.3);
            ctx.lineTo(s * 0.8, 0);
            ctx.lineTo(0, s * 0.3);
            ctx.closePath();
            ctx.stroke();

            ctx.restore();
          } else {
            // Draw Floating 3D Text Badge Artifact
            ctx.save();
            ctx.translate(x2d, y2d);
            ctx.font = `bold ${Math.max(11, 14 * scale)}px "JetBrains Mono", monospace`;
            
            // Text Background Box
            const textMetrics = ctx.measureText(obj.label);
            const w = textMetrics.width + 12;
            const h = 22 * scale;
            
            ctx.fillStyle = isDark ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.85)';
            ctx.strokeStyle = strokeStyle;
            ctx.beginPath();
            ctx.roundRect(-6, -h / 2, w, h, 6);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = textStyle;
            ctx.fillText(obj.label, 0, 4 * scale);
            ctx.restore();
          }

          // Draw Node Points
          ctx.fillStyle = nodeFill;
          ctx.beginPath();
          ctx.arc(x2d, y2d, Math.max(2, 4 * scale), 0, Math.PI * 2);
          ctx.fill();
        }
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
      className="fixed inset-0 pointer-events-none z-0 opacity-100"
    />
  );
}
