/* actors.js —— 小王子（站立+球面行走起伏）、玻璃罩红玫瑰、羊毛毡狐狸、靠近微光呼吸 */
(function () {
  'use strict';
  const LP = window.LP;
  const NOOP = function () {};

  // ---------- 靠近高亮：边缘微光呼吸 + 柔和外发光壳 + 脚下微光环 ----------
  function attachHighlight(root, mats, opts) {
    opts = opts || {};
    const col = new THREE.Color(opts.color || 0xffe3a8);
    const r = opts.shellR || 0.16;
    const h = opts.shellY || 0.16;

    // 外发光呼吸壳（BackSide Fresnel，不参与射线检测）
    const shellGeo = new THREE.SphereGeometry(r, 20, 14);
    shellGeo.scale(1, opts.scaleY || 1.25, 1);
    const shellMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: col }, uStr: { value: 0 } },
      vertexShader:
        'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 uColor; uniform float uStr; varying vec3 vN;' +
        'void main(){ float f = pow(clamp(-dot(vN, vec3(0.0,0.0,1.0)), 0.0, 1.0), 2.5); gl_FragColor = vec4(uColor * f * uStr, f * uStr * 0.75); }',
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    const shell = new THREE.Mesh(shellGeo, shellMat);
    shell.position.y = h;
    shell.raycast = NOOP;
    root.add(shell);

    // 底部微光细环（不参与射线检测）
    const ringGeo = new THREE.RingGeometry(r * 0.72, r * 0.92, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: col, transparent: true, opacity: 0, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = opts.ringY !== undefined ? opts.ringY : 0.026;
    ring.raycast = NOOP;
    root.add(ring);

    const savedRim = mats.map(function (m) {
      return { mat: m, baseCol: m.userData.rimColor ? m.userData.rimColor.value.clone() : null };
    });

    root.highlight = 0;
    root.userData.setHighlight = function (active, dt, t) {
      const target = active ? 1 : 0;
      const k = 1 - Math.exp(-dt * 6.5);
      root.highlight += (target - root.highlight) * k;
      if (root.highlight < 0.002 && !active) root.highlight = 0;
      const breath = 0.68 + 0.32 * Math.sin(t * 3.8);
      const v = root.highlight * breath;
      shellMat.uniforms.uStr.value = v * 0.62;
      ringMat.opacity = v * 0.65;
      ring.scale.setScalar(1 + 0.06 * Math.sin(t * 3.8));
      for (let i = 0; i < savedRim.length; i++) {
        const s = savedRim[i], ud = s.mat.userData;
        if (ud && ud.rimStr) {
          ud.rimStr.value = ud.rimBase + v * 0.75;
          ud.rimColor.value.copy(s.baseCol).lerp(col, root.highlight * 0.65);
        }
      }
    };
  }

  // 递归给整棵子树挂载 actorKey，并添加半径 0.22 的不可见专用球形碰撞体
  function tagActorMeshes(root, key, centerY) {
    root.userData.actorKey = key;
    root.traverse(function (o) {
      if (o.raycast !== NOOP) {
        o.userData = o.userData || {};
        o.userData.actorKey = key;
      }
    });
    const hitMat = new THREE.MeshBasicMaterial({
      colorWrite: false, depthWrite: false, transparent: true, opacity: 0
    });
    const hitSphere = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), hitMat);
    hitSphere.position.y = centerY;
    hitSphere.name = key + '_hitSphere';
    hitSphere.castShadow = false;
    hitSphere.receiveShadow = false;
    hitSphere.userData.actorKey = key;
    root.add(hitSphere);
    root.userData.hitSphere = hitSphere;
  }

  // ---------- 小王子（总高约 0.50 单位） ----------
  LP.createPrince = function () {
    const root = new THREE.Group();
    root.name = 'prince';
    root.scale.setScalar(1.38);
    root.radius = 0.18;
    const body = new THREE.Group();
    root.add(body);

    const coat = LP.clay(0x6e9c6b, { rim: 0.38, rimColor: 0xf6ffe0 });
    const coatDark = LP.clay(0x557d55, { rim: 0.3 });
    const skin = LP.clay(0xf7d8bf, { rim: 0.35, rimColor: 0xffe6d0 });
    const hair = LP.clay(0xf2c04c, { rim: 0.45, rimColor: 0xfff2c0 });
    const scarf = LP.clay(0xf4c542, { rim: 0.4, rimColor: 0xfff4c8 });
    const boots = LP.clay(0x6b4b3e, { rim: 0.2 });
    const dark = LP.clay(0x2b2130, { rim: 0, roughness: 0.6 });
    const blush = LP.clay(0xf2a3a0, { rim: 0 });

    const legs = [];
    [-1, 1].forEach(function (s) {
      const hip = new THREE.Group();
      hip.position.set(0.022 * s, 0.075, 0);
      const leg = LP.mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.06, 6), coatDark);
      leg.position.y = -0.03;
      const boot = LP.mesh(new THREE.BoxGeometry(0.03, 0.02, 0.042), boots);
      boot.position.set(0, -0.065, 0.006);
      hip.add(leg, boot);
      body.add(hip);
      legs.push(hip);
    });

    const torso = LP.mesh(new THREE.CylinderGeometry(0.042, 0.082, 0.15, 7), coat);
    torso.position.y = 0.145;
    body.add(torso);
    const belt = LP.mesh(new THREE.CylinderGeometry(0.06, 0.062, 0.012, 7), coatDark);
    belt.position.y = 0.13;
    body.add(belt);

    const arms = [];
    [-1, 1].forEach(function (s) {
      const sh = new THREE.Group();
      sh.position.set(0.048 * s, 0.205, 0);
      const arm = LP.mesh(new THREE.CylinderGeometry(0.013, 0.011, 0.086, 5), coat);
      arm.position.y = -0.043;
      const cuff = LP.mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.012, 6), coatDark);
      cuff.position.y = -0.082;
      const hand = LP.mesh(new THREE.IcosahedronGeometry(0.012, 0), skin);
      hand.position.y = -0.094;
      sh.add(arm, cuff, hand);
      sh.rotation.z = 0.24 * s;
      body.add(sh);
      arms.push(sh);
    });

    const headG = new THREE.Group();
    headG.position.y = 0.272;
    body.add(headG);
    headG.add(LP.mesh(new THREE.IcosahedronGeometry(0.062, 1), skin));
    [-1, 1].forEach(function (s) {
      const eye = LP.mesh(new THREE.SphereGeometry(0.0075, 6, 4), dark, { noCast: true });
      eye.position.set(0.022 * s, 0.004, 0.056);
      const ck = LP.mesh(new THREE.SphereGeometry(0.009, 6, 4), blush, { noCast: true });
      ck.position.set(0.036 * s, -0.016, 0.047);
      ck.scale.z = 0.4;
      headG.add(eye, ck);
    });
    const spikeGeo = new THREE.ConeGeometry(0.02, 0.065, 5);
    spikeGeo.translate(0, 0.032, 0);
    for (let i = 0; i < 11; i++) {
      const sp = LP.mesh(spikeGeo, hair);
      const a = (i / 11) * Math.PI * 2;
      const tilt = i % 2 ? 0.9 : 0.6;
      sp.position.set(Math.sin(a) * 0.03, 0.035, Math.cos(a) * 0.03 - 0.006);
      sp.rotation.set(Math.cos(a) * tilt, 0, -Math.sin(a) * tilt);
      headG.add(sp);
    }
    const crown = LP.mesh(new THREE.IcosahedronGeometry(0.05, 1), hair);
    crown.position.set(0, 0.03, -0.01);
    crown.scale.set(1.05, 0.7, 1.05);
    headG.add(crown);

    const ring = LP.mesh(new THREE.TorusGeometry(0.036, 0.013, 5, 10), scarf);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.215;
    body.add(ring);
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0.02, 0.215, -0.03);
    const tailGeo = new THREE.BoxGeometry(0.026, 0.008, 0.13);
    tailGeo.translate(0, 0, -0.065);
    tailPivot.add(LP.mesh(tailGeo, scarf));
    body.add(tailPivot);

    const st = { legs: legs, arms: arms, head: headG, tail: tailPivot, body: body, walking: false, moving: 0, phase: 0 };
    root.userData.state = st;

    root.userData.update = function (t, dt) {
      const targetM = st.walking ? 1 : 0;
      st.moving += (targetM - st.moving) * (1 - Math.exp(-(dt || 0.016) * 12));
      if (st.moving > 0.01) st.phase += (dt || 0.016) * 12.5;
      const m = st.moving;
      const s = Math.sin(st.phase);
      // 走路轻微上下起伏 + 摆臂迈腿；始终相对球面法线直立（不额外前倾）
      body.scale.y = 1 + 0.018 * Math.sin(t * 2.1) * (1 - m);
      body.position.y = Math.abs(s) * 0.024 * m;
      body.rotation.z = s * 0.035 * m;
      body.rotation.x = 0;
      legs[0].rotation.x = s * 0.58 * m;
      legs[1].rotation.x = -s * 0.58 * m;
      arms[0].rotation.x = -s * 0.44 * m + 0.06 * Math.sin(t * 2.1) * (1 - m);
      arms[1].rotation.x = s * 0.44 * m - 0.06 * Math.sin(t * 2.1) * (1 - m);
      headG.rotation.y = 0.18 * Math.sin(t * 0.45) * (1 - m);
      headG.rotation.z = 0.04 * Math.sin(t * 0.9) * (1 - m) - s * 0.03 * m;
      tailPivot.rotation.y = (0.5 - 0.35 * m) + (0.25 + 0.12 * m) * Math.sin(t * (2.6 + 3.2 * m));
      tailPivot.rotation.x = (-0.25 + 0.16 * m) + 0.14 * Math.sin(t * (3.3 + 3.0 * m) + 1);
    };
    return root;
  };

  // ---------- 玻璃罩材质：Fresnel 边缘 + 双高光反光（离线无 HDR 也清晰可见） ----------
  function createGlassDomeMat() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(-0.62, 0.72, 0.31).normalize() },
        uRimCol: { value: new THREE.Color(0xdff2ff) },
        uSpecCol: { value: new THREE.Color(0xfff6e4) }
      },
      vertexShader: [
        'varying vec3 vWN; varying vec3 vWP; varying vec3 vLP;',
        'void main(){',
        '  vLP = position;',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWP = wp.xyz;',
        '  vWN = normalize(mat3(modelMatrix) * normal);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uSunDir; uniform vec3 uRimCol; uniform vec3 uSpecCol;',
        'varying vec3 vWN; varying vec3 vWP; varying vec3 vLP;',
        'void main(){',
        '  vec3 N = normalize(vWN);',
        '  if (!gl_FrontFacing) N = -N;',
        '  vec3 V = normalize(cameraPosition - vWP);',
        '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
        '  float fres = pow(1.0 - ndv, 2.25);',
        '  vec3 H1 = normalize(uSunDir + V);',
        '  float spec1 = pow(max(dot(N, H1), 0.0), 72.0) * 1.35;',
        '  float sheen1 = pow(max(dot(N, H1), 0.0), 14.0) * 0.32;',
        '  vec3 skyDir = normalize(vec3(0.55, 0.45, 0.70));',
        '  vec3 H2 = normalize(skyDir + V);',
        '  float spec2 = pow(max(dot(N, H2), 0.0), 36.0) * 0.55;',
        '  // 玻璃罩弧面长条反光带（随视角微微滑动）',
        '  vec3 R = reflect(-V, N);',
        '  float streak = smoothstep(0.76, 0.96, dot(normalize(vec3(R.x, R.y * 0.35, R.z)), normalize(vec3(-0.55, 0.25, 0.80)))) * 0.42;',
        '  vec3 col = uRimCol * (0.18 + fres * 0.95) + uSpecCol * (spec1 + sheen1 + streak) + vec3(0.78, 0.88, 1.0) * spec2;',
        '  float alpha = clamp(0.08 + fres * 0.48 + spec1 * 0.75 + sheen1 * 0.28 + spec2 * 0.4 + streak * 0.55, 0.0, 0.94);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
  }

  // ---------- 玫瑰 + 玻璃罩（总高约 0.35 单位） ----------
  LP.createRose = function () {
    const root = new THREE.Group();
    root.name = 'rose';
    root.radius = 0.22;
    root.userData.interactable = 'rose';
    root.userData.bubbleHeight = 0.42;

    const soilMat = LP.clay(0x8a6152, { rim: 0.22 });
    const trayMat = LP.clay(0xd7b999, { rim: 0.3 });
    const stemMat = LP.clay(0x4f8452, { rim: 0.32, rimColor: 0xdfffcf });
    const petalOut = LP.clay(0xd62f43, { rim: 0.45, rimColor: 0xffb8c2, roughness: 0.78 });
    const petalIn = LP.clay(0xee475c, { rim: 0.48, rimColor: 0xffd0d6, roughness: 0.75 });
    const coreMat = LP.clay(0xa81c2e, { rim: 0.3, roughness: 0.8 });

    // 黏土底座与泥土小丘（底座下沿略向下延伸作台基裙边，斜坡上竖直站立时下坡侧也不会悬空）
    const tray = LP.mesh(new THREE.CylinderGeometry(0.112, 0.128, 0.084, 16), trayMat);
    tray.position.y = -0.018;
    const soil = LP.mesh(new THREE.SphereGeometry(0.082, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52), soilMat);
    soil.position.y = 0.018;
    soil.scale.y = 0.42;
    root.add(tray, soil);

    // 花茎、刺与叶片
    const stem1 = LP.mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.10, 6), stemMat);
    stem1.position.set(0, 0.072, 0);
    stem1.rotation.z = 0.06;
    const stem2 = LP.mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.095, 6), stemMat);
    stem2.position.set(-0.006, 0.165, 0.003);
    stem2.rotation.z = -0.09;
    root.add(stem1, stem2);

    [-1, 1].forEach(function (s, idx) {
      const leaf = LP.mesh(new THREE.ConeGeometry(0.022, 0.058, 5), stemMat);
      leaf.scale.set(1, 1, 0.38);
      leaf.position.set(s * 0.026, 0.095 + idx * 0.04, 0.006 * s);
      leaf.rotation.z = -s * 1.05;
      leaf.rotation.y = s * 0.3;
      const thorn = LP.mesh(new THREE.ConeGeometry(0.005, 0.016, 4), stemMat);
      thorn.position.set(-s * 0.011, 0.075 + idx * 0.055, 0);
      thorn.rotation.z = s * 1.3;
      root.add(leaf, thorn);
    });

    // 红玫瑰花头（预留 blossom 引用给 P3 三段生长）
    const blossom = new THREE.Group();
    blossom.position.set(-0.002, 0.215, 0.005);
    blossom.rotation.set(0.14, 0.2, -0.1);
    root.add(blossom);

    for (let i = 0; i < 5; i++) {
      const sep = LP.mesh(new THREE.ConeGeometry(0.011, 0.032, 4), stemMat);
      const a = (i / 5) * Math.PI * 2;
      sep.position.set(Math.cos(a) * 0.018, -0.006, Math.sin(a) * 0.018);
      sep.rotation.set(Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15);
      blossom.add(sep);
    }
    const budCore = LP.mesh(new THREE.IcosahedronGeometry(0.024, 1), coreMat);
    budCore.scale.set(0.9, 1.25, 0.9);
    budCore.position.y = 0.018;
    blossom.add(budCore);

    const pGeoIn = new THREE.SphereGeometry(0.028, 7, 6, 0, Math.PI * 1.05, 0, Math.PI * 0.72);
    for (let i = 0; i < 5; i++) {
      const p = LP.mesh(pGeoIn, petalIn);
      const a = (i / 5) * Math.PI * 2 + 0.3;
      p.position.set(Math.cos(a) * 0.012, 0.018, Math.sin(a) * 0.012);
      p.rotation.y = -a + Math.PI * 0.5;
      p.rotation.x = 0.28;
      blossom.add(p);
    }
    const pGeoOut = new THREE.SphereGeometry(0.038, 7, 6, 0, Math.PI * 1.0, 0, Math.PI * 0.74);
    for (let i = 0; i < 7; i++) {
      const p = LP.mesh(pGeoOut, petalOut);
      const a = (i / 7) * Math.PI * 2;
      p.position.set(Math.cos(a) * 0.018, 0.015, Math.sin(a) * 0.018);
      p.rotation.y = -a + Math.PI * 0.5;
      p.rotation.x = 0.52;
      blossom.add(p);
    }

    // 玻璃罩（高约 0.35 单位；不直接参与拾取，统一交由 actorKey 子树与 0.22 球形碰撞体处理）
    const dome = new THREE.Group();
    const glassMat = createGlassDomeMat();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.102, 0.20, 28, 1, true), glassMat);
    wall.position.y = 0.122;
    wall.renderOrder = 4;
    wall.raycast = NOOP;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.098, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), glassMat);
    cap.position.y = 0.222;
    cap.renderOrder = 4;
    cap.raycast = NOOP;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), glassMat);
    knob.position.y = 0.336; // 顶高 0.354 单位
    knob.renderOrder = 5;
    knob.raycast = NOOP;
    dome.add(wall, cap, knob);
    root.add(dome);

    root.userData.blossom = blossom;
    root.userData.dome = dome;
    root.userData.glassMat = glassMat;

    attachHighlight(root, [trayMat, stemMat, petalOut, petalIn], {
      color: 0xffc8b8, shellR: 0.135, shellY: 0.175, scaleY: 1.48
    });
    tagActorMeshes(root, 'rose', 0.17);

    root.userData.update = function (t) {
      blossom.rotation.z = -0.1 + 0.035 * Math.sin(t * 1.5);
      blossom.rotation.x = 0.14 + 0.025 * Math.cos(t * 1.2);
    };
    return root;
  };

  // ---------- 羊毛毡纹理（程序化细密纤维凹凸贴图） ----------
  let _feltTex = null;
  function getFeltBump() {
    if (_feltTex) return _feltTex;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * 128, y = Math.random() * 128;
      const a = Math.random() * Math.PI * 2, len = 2.5 + Math.random() * 4.5;
      const v = (95 + Math.random() * 90) | 0;
      g.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.38)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      g.stroke();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    _feltTex = tex;
    return tex;
  }

  function feltMat(color, rimCol) {
    const m = LP.clay(color, { flat: false, roughness: 0.98, rim: 0.54, rimColor: rimCol || 0xffe2c4 });
    m.bumpMap = getFeltBump();
    m.bumpScale = 0.016;
    return m;
  }

  // ---------- 羊毛毡坐姿狐狸（总坐高约 0.25 单位 = 角色身高一半） ----------
  LP.createFox = function () {
    const root = new THREE.Group();
    root.name = 'fox';
    root.radius = 0.22;
    root.userData.interactable = 'fox';
    root.userData.bubbleHeight = 0.32;

    const orange = feltMat(0xe07339, 0xffe0be);
    const cream = feltMat(0xf7ead8, 0xfff5e6);
    const cocoa = feltMat(0x3b2622, 0xc89f88);

    // 坐姿躯干与后腿蹲姿
    const torso = LP.mesh(new THREE.IcosahedronGeometry(0.062, 2), orange);
    torso.scale.set(0.92, 1.18, 0.95);
    torso.position.set(0, 0.072, -0.006);
    root.add(torso);

    [-1, 1].forEach(function (s) {
      const haunch = LP.mesh(new THREE.IcosahedronGeometry(0.038, 2), orange);
      haunch.scale.set(0.85, 0.95, 1.1);
      haunch.position.set(0.044 * s, 0.038, -0.012);
      const leg = LP.mesh(new THREE.CylinderGeometry(0.013, 0.012, 0.068, 8), orange);
      leg.position.set(0.023 * s, 0.036, 0.036);
      const paw = LP.mesh(new THREE.SphereGeometry(0.015, 8, 6), cocoa);
      paw.scale.set(0.95, 0.65, 1.25);
      paw.position.set(0.023 * s, 0.010, 0.045);
      root.add(haunch, leg, paw);
    });

    // 胸前蓬松白毛
    const bib = LP.mesh(new THREE.IcosahedronGeometry(0.040, 2), cream);
    bib.scale.set(0.82, 1.05, 0.65);
    bib.position.set(0, 0.095, 0.042);
    root.add(bib);

    // 头部 + 尖吻 + 大耳（耳尖高约 0.255 单位）
    const headG = new THREE.Group();
    headG.position.set(0, 0.156, 0.016);
    root.add(headG);

    const skull = LP.mesh(new THREE.IcosahedronGeometry(0.052, 2), orange);
    skull.scale.set(1.06, 0.92, 0.98);
    headG.add(skull);

    [-1, 1].forEach(function (s) {
      const cheek = LP.mesh(new THREE.IcosahedronGeometry(0.030, 1), cream);
      cheek.scale.set(0.95, 0.72, 0.85);
      cheek.position.set(0.032 * s, -0.012, 0.022);
      const eye = LP.mesh(new THREE.SphereGeometry(0.0065, 8, 6), cocoa, { noCast: true });
      eye.position.set(0.022 * s, 0.005, 0.046);
      headG.add(cheek, eye);

      const earG = new THREE.Group();
      earG.position.set(0.034 * s, 0.036, -0.004);
      earG.rotation.z = -0.24 * s;
      earG.rotation.x = 0.08;
      const earOut = LP.mesh(new THREE.ConeGeometry(0.024, 0.072, 6), orange);
      earOut.scale.set(1, 1, 0.55);
      earOut.position.y = 0.032;
      const earIn = LP.mesh(new THREE.ConeGeometry(0.015, 0.048, 5), cream, { noCast: true });
      earIn.scale.set(1, 1, 0.35);
      earIn.position.set(0, 0.026, 0.007);
      const earTip = LP.mesh(new THREE.ConeGeometry(0.011, 0.024, 6), cocoa);
      earTip.scale.set(1, 1, 0.56);
      earTip.position.y = 0.056;
      earG.add(earOut, earIn, earTip);
      headG.add(earG);
    });

    const snout = LP.mesh(new THREE.ConeGeometry(0.026, 0.058, 7), orange);
    snout.rotation.x = Math.PI * 0.52;
    snout.scale.set(0.95, 1, 0.78);
    snout.position.set(0, -0.010, 0.056);
    const jaw = LP.mesh(new THREE.ConeGeometry(0.020, 0.048, 6), cream, { noCast: true });
    jaw.rotation.x = Math.PI * 0.54;
    jaw.position.set(0, -0.017, 0.052);
    const nose = LP.mesh(new THREE.SphereGeometry(0.007, 8, 6), cocoa, { noCast: true });
    nose.position.set(0, -0.007, 0.086);
    headG.add(snout, jaw, nose);

    // 蓬松大尾巴（环抱身侧，白尾尖）
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0.015, 0.036, -0.045);
    const tailMain = LP.mesh(new THREE.IcosahedronGeometry(0.036, 2), orange);
    tailMain.scale.set(0.85, 0.82, 1.85);
    tailMain.position.set(0.052, 0.006, -0.015);
    tailMain.rotation.y = 0.85;
    const tailTip = LP.mesh(new THREE.IcosahedronGeometry(0.027, 2), cream);
    tailTip.scale.set(0.85, 0.82, 1.25);
    tailTip.position.set(0.095, 0.010, 0.028);
    tailTip.rotation.y = 1.25;
    tailPivot.add(tailMain, tailTip);
    root.add(tailPivot);

    attachHighlight(root, [orange, cream, cocoa], {
      color: 0xffdca0, shellR: 0.135, shellY: 0.125, scaleY: 1.18
    });
    tagActorMeshes(root, 'fox', 0.13);

    root.userData.update = function (t) {
      headG.rotation.z = 0.07 * Math.sin(t * 1.1);
      headG.rotation.y = 0.14 * Math.sin(t * 0.65 + 0.8);
      tailPivot.rotation.y = 0.14 * Math.sin(t * 1.9);
      torso.scale.y = 1.18 + 0.02 * Math.sin(t * 2.2);
    };
    return root;
  };
})();
