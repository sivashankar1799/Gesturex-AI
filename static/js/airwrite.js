/* GestureX AI — Air drawing canvas (neon trails) */
window.AirWrite = (function () {
    let canvas, ctx;
    let active = false;
    let points = [];   // [{x,y}] in display coords
    let normPoints = []; // normalized [0..1] for backend
  
    function init(canvasEl) {
      canvas = canvasEl;
      ctx = canvas.getContext('2d');
      resize();
      window.addEventListener('resize', resize);
    }
  
    function resize() {
      if (!canvas) return;
      canvas.width = canvas.clientWidth || canvas.parentElement.clientWidth;
      canvas.height = canvas.clientHeight || canvas.parentElement.clientHeight;
    }
  
    function setActive(state) {
      active = state;
      if (!state) {
        // keep the drawing visible; do not clear automatically
      }
    }
    function isActive() { return active; }
  
    // add normalized point (0..1) from index fingertip; flip x for mirrored cam
    function addPoint(nx, ny) {
      if (!active) return;
      const x = (1 - nx) * canvas.width;
      const y = ny * canvas.height;
      points.push({ x, y });
      normPoints.push([nx, ny]);
      render();
    }
  
    function render() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (points.length < 2) return;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
  
      // outer glow
      ctx.strokeStyle = 'rgba(0,245,255,0.25)';
      ctx.lineWidth = 16;
      stroke();
      // mid
      ctx.strokeStyle = 'rgba(255,0,170,0.6)';
      ctx.lineWidth = 7;
      stroke();
      // core
      ctx.strokeStyle = '#eafdff';
      ctx.lineWidth = 2.5;
      stroke();
  
      // leading dot
      const last = points[points.length - 1];
      ctx.beginPath();
      ctx.fillStyle = '#00f5ff';
      ctx.shadowColor = '#00f5ff';
      ctx.shadowBlur = 18;
      ctx.arc(last.x, last.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  
    function stroke() {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
  
    function clear() {
      points = [];
      normPoints = [];
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  
    function getNormPoints() { return normPoints.slice(); }
    function hasContent() { return normPoints.length > 4; }
  
    return { init, setActive, isActive, addPoint, clear, getNormPoints, hasContent };
  })();