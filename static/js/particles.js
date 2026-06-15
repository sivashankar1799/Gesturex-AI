/* GestureX AI — Three.js background particle field */
(function () {
    const canvas = document.getElementById('bg-particles');
    if (!canvas || typeof THREE === 'undefined') return;
  
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
  
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 1, 1500);
    camera.position.z = 500;
  
    const COUNT = 1400;
    const positions = new Float32Array(COUNT * 3);
    const colorChoices = [
      [0.0, 0.96, 1.0],   // cyan
      [0.0, 0.5, 1.0],    // blue
      [1.0, 0.0, 0.66],   // magenta
    ];
    const colors = new Float32Array(COUNT * 3);
  
    for (let i = 0; i < COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 1600;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 1000;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1000;
      const c = colorChoices[Math.floor(Math.random() * colorChoices.length)];
      colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
    }
  
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  
    const mat = new THREE.PointsMaterial({
      size: 2.6, vertexColors: true, transparent: true,
      opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
    });
  
    const points = new THREE.Points(geo, mat);
    scene.add(points);
  
    let mouseX = 0, mouseY = 0;
    window.addEventListener('mousemove', (e) => {
      mouseX = (e.clientX - window.innerWidth / 2) * 0.0004;
      mouseY = (e.clientY - window.innerHeight / 2) * 0.0004;
    });
  
    function animate() {
      requestAnimationFrame(animate);
      points.rotation.y += 0.0006 + mouseX;
      points.rotation.x += 0.0003 + mouseY;
      renderer.render(scene, camera);
    }
    animate();
  
    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  })();