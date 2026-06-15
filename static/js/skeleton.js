/* GestureX AI — Three.js 3D hand skeleton overlay renderer */
window.Skeleton = (function () {
    const HAND_CONNECTIONS = [
      [0,1],[1,2],[2,3],[3,4],
      [0,5],[5,6],[6,7],[7,8],
      [5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],
      [13,17],[17,18],[18,19],[19,20],
      [0,17],
    ];
  
    let renderer, scene, camera, canvas;
    let handGroups = [];
  
    function init(canvasEl) {
      canvas = canvasEl;
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      scene = new THREE.Scene();
      camera = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
      resize();
      animate();
      window.addEventListener('resize', resize);
    }
  
    function resize() {
      if (!canvas) return;
      const w = canvas.clientWidth || canvas.parentElement.clientWidth;
      const h = canvas.clientHeight || canvas.parentElement.clientHeight;
      canvas.width = w; canvas.height = h;
      renderer.setSize(w, h, false);
      camera.left = 0; camera.right = w; camera.top = 0; camera.bottom = h;
      camera.updateProjectionMatrix();
    }
  
    function clearHands() {
      handGroups.forEach(g => scene.remove(g));
      handGroups = [];
    }
  
    // hands: [{handedness, landmarks:[[x,y,z]...]}]
    function update(hands) {
      clearHands();
      const w = canvas.width, h = canvas.height;
  
      hands.forEach(hand => {
        const group = new THREE.Group();
        const isRight = hand.handedness === 'Right';
        const boneColor = isRight ? 0xffd500 : 0xaa66ff;
        const jointColor = 0x00f5ff;
  
        const lm = hand.landmarks.map(p => {
          // mirror x to match flipped video
          const x = (1 - p[0]) * w;
          const y = p[1] * h;
          return new THREE.Vector3(x, y, 0);
        });
  
        // bones
        HAND_CONNECTIONS.forEach(([a, b]) => {
          const g = new THREE.BufferGeometry().setFromPoints([lm[a], lm[b]]);
          const m = new THREE.LineBasicMaterial({
            color: boneColor, transparent: true, opacity: 0.9,
            blending: THREE.AdditiveBlending,
          });
          group.add(new THREE.Line(g, m));
        });
  
        // glowing joints
        lm.forEach((p, i) => {
          const r = (i === 0) ? 7 : (i % 4 === 0 ? 6 : 4);
          const cg = new THREE.CircleGeometry(r, 16);
          const cm = new THREE.MeshBasicMaterial({
            color: jointColor, transparent: true, opacity: 0.95,
            blending: THREE.AdditiveBlending,
          });
          const mesh = new THREE.Mesh(cg, cm);
          mesh.position.copy(p);
          group.add(mesh);
  
          // outer glow ring
          const rg = new THREE.RingGeometry(r, r + 3, 16);
          const rm = new THREE.MeshBasicMaterial({
            color: jointColor, transparent: true, opacity: 0.35,
            blending: THREE.AdditiveBlending,
          });
          const ring = new THREE.Mesh(rg, rm);
          ring.position.copy(p);
          group.add(ring);
        });
  
        scene.add(group);
        handGroups.push(group);
      });
    }
  
    function animate() {
      requestAnimationFrame(animate);
      if (renderer) renderer.render(scene, camera);
    }
  
    return { init, update, clearHands, resize };
  })();