/* world.js —— 灯光、星球、柔光地面、银河天球、星点、装饰物 */
(function () {
  'use strict';
  const LP = window.LP;

  // 场景布局（单位方向向量），后续阶段的玫瑰 / 狐狸也按这里就位
  // 玫瑰（右前草坡）与狐狸（左前麦坡）均在 55° 可行走上限内，窄视口（含侧边打开控制台）也完整入画且留足边距
  LP.LAYOUT = {
    prince: LP.dir(0, 1, 0),
    rose: LP.dir(0.50, 0.79, 0.08),
    fox: LP.dir(-0.39, 0.79, 0.47),
    volcanoes: [LP.dir(-0.72, 0.55, -0.42), LP.dir(-0.9, 0.18, -0.4)],
    rocks: [LP.dir(0.3, 0.8, -0.5), LP.dir(0.85, 0.1, -0.5), LP.dir(-0.2, -0.4, 0.9), LP.dir(0.1, -0.9, -0.4), LP.dir(0.6, -0.5, 0.6)],
    tufts: [LP.dir(0.25, 0.9, 0.35), LP.dir(-0.22, 0.87, 0.44), LP.dir(0.45, 0.83, -0.05), LP.dir(-0.50, 0.74, 0.44), LP.dir(0.2, 0.3, -0.93), LP.dir(-0.1, -0.7, 0.7), LP.dir(0.9, -0.3, 0.2)]
  };

  // ---------- 灯光：暖黄主光 + 淡蓝环境光 ----------
  function buildLights(scene) {
    const hemi = new THREE.HemisphereLight(0xa8bcff, 0x7a6488, 0.85);
    scene.add(hemi);
    const amb = new THREE.AmbientLight(0xb8c6f0, 0.14);
    scene.add(amb);

    const sun = new THREE.DirectionalLight(0xffcf8a, 1.1);
    sun.position.set(-4.0, 4.6, 1.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const s = sun.shadow.camera;
    s.left = -2; s.right = 2; s.top = 2; s.bottom = -2; s.near = 1; s.far = 14;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);
    return { hemi: hemi, amb: amb, sun: sun };
  }

  // ---------- 星球：低多边形 + 顶点色手作斑驳 ----------
  function buildPlanet() {
    const R = LP.PLANET_R;
    const geo = new THREE.IcosahedronGeometry(R, 4); // 非索引几何，共点顶点位移一致，不会裂缝
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      v.multiplyScalar(R + LP.heightAt(v));
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    // 每个三角面一种颜色：暖沙底色 + 3 块集中的低饱和暖苔绿小岛（告别零散霉斑）
    const sand = new THREE.Color(0xeed1ac);
    const dusk = new THREE.Color(0xe3b896);
    const islands = [
      { dir: LP.LAYOUT.rose, r: 0.38, col: new THREE.Color(0xc9c796) },
      { dir: LP.LAYOUT.fox, r: 0.40, col: new THREE.Color(0xd7ca90) },
      { dir: LP.dir(-0.15, 0.72, -0.68), r: 0.34, col: new THREE.Color(0xcbc89a) }
    ];
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
    for (let f = 0; f < pos.count; f += 3) {
      a.fromBufferAttribute(pos, f);
      b.fromBufferAttribute(pos, f + 1);
      d.fromBufferAttribute(pos, f + 2);
      const cen = a.add(b).add(d).normalize();
      const warmWave = Math.sin(cen.x * 2.4 - cen.z * 1.9 + 0.8);
      const edgeWobble = 0.05 * Math.sin(cen.x * 7.1 + cen.y * 6.3 - cen.z * 5.7);
      c.copy(sand).lerp(dusk, THREE.MathUtils.smoothstep(warmWave, 0.1, 0.9) * 0.32);
      for (let m = 0; m < islands.length; m++) {
        const isl = islands[m];
        const ang = Math.acos(THREE.MathUtils.clamp(cen.dot(isl.dir), -1, 1)) + edgeWobble;
        const w = 1 - THREE.MathUtils.smoothstep(ang, isl.r * 0.55, isl.r);
        if (w > 0) c.lerp(isl.col, w * 0.82);
      }
      const j = 1 + (Math.random() - 0.5) * 0.035;
      for (let k = 0; k < 3; k++) {
        colors[(f + k) * 3] = c.r * j;
        colors[(f + k) * 3 + 1] = c.g * j;
        colors[(f + k) * 3 + 2] = c.b * j;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = LP.clay(0xffffff, { vertexColors: true, pools: true, rim: 0.2, rimColor: 0xffd2a0 });
    const planet = LP.mesh(geo, mat, { noCast: true });
    planet.name = 'planet';
    return planet;
  }

  // ---------- 柔光地面：星球外圈暖色光晕（脚下光池在星球着色器里，见 core.js pools） ----------
  function buildHalo() {
    const geo = new THREE.SphereGeometry(LP.PLANET_R * 1.11, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xffcf94) }, uStr: { value: 0.52 } },
      vertexShader:
        'varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 uColor; uniform float uStr; varying vec3 vN;' +
        'void main(){ float i = pow(clamp(0.68 - dot(vN, vec3(0.0,0.0,1.0)), 0.0, 1.0), 3.8); gl_FragColor = vec4(uColor * i * uStr, i); }',
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    return new THREE.Mesh(geo, mat);
  }

  // 设置地面光池：idx 0 = 角色脚下，1–8 = 小灯
  LP.setPool = function (idx, dir, strength, color) {
    const ud = LP.world.planet.material.userData;
    const n = dir.clone().normalize();
    ud.pools[idx].set(n.x, n.y, n.z, strength);
    if (color !== undefined) ud.poolCols[idx].set(color);
  };

  // ---------- 银河天球（程序化着色） ----------
  const SKY_FRAG = [
    'uniform float uDay; uniform vec3 uBandN; varying vec3 vDir;',
    'float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }',
    'float noise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);',
    ' return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),',
    '  mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }',
    'float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }',
    'void main(){',
    ' vec3 d = normalize(vDir); float y = d.y;',
    ' vec3 col = mix(vec3(0.12,0.10,0.24), vec3(0.02,0.03,0.09), smoothstep(-0.35, 0.85, y));',
    ' float bd = dot(d, uBandN); float band = exp(-bd*bd/0.07);',
    ' float n = fbm(d*3.2); float dust = fbm(d*7.5+3.0);',
    ' float mw = band * smoothstep(0.25, 0.8, n);',
    ' vec3 mwCol = mix(vec3(0.52,0.44,0.78), vec3(1.0,0.83,0.64), smoothstep(0.4,0.8,n));',
    ' col += mwCol * mw * 0.95 * (1.0 - 0.6*smoothstep(0.52,0.72,dust));',
    ' col += vec3(0.24,0.18,0.42) * band * 0.3;',
    ' vec3 dayCol = mix(vec3(0.98,0.85,0.72), vec3(0.47,0.67,0.92), smoothstep(-0.2,0.7,y));',
    ' col = mix(col, dayCol, uDay);',
    ' gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function buildSky() {
    const geo = new THREE.SphereGeometry(90, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uDay: { value: 0 }, uBandN: { value: LP.dir(0.62, 0.52, -0.59) } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false
    });
    const sky = new THREE.Mesh(geo, mat);
    sky.renderOrder = -10;
    return sky;
  }

  // ---------- 星点（带闪烁，40% 集中在银河带附近） ----------
  function buildStars(bandN) {
    const N = 1800;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), phase = new Float32Array(N);
    const v = new THREE.Vector3(), tmp = new THREE.Vector3();
    const palette = [new THREE.Color(0xffffff), new THREE.Color(0xffe4bf), new THREE.Color(0xcfe0ff), new THREE.Color(0xffd0d8)];
    for (let i = 0; i < N; i++) {
      v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize();
      if (i < N * 0.4) {
        tmp.copy(bandN).multiplyScalar(v.dot(bandN) * 0.85); // 往银河平面压缩
        v.sub(tmp).normalize();
      }
      v.multiplyScalar(80);
      pos.set([v.x, v.y, v.z], i * 3);
      const c = palette[(Math.random() * palette.length) | 0];
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = Math.random() < 0.06 ? 3.2 + Math.random() * 2 : 1.2 + Math.random() * 1.6;
      phase[i] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPR: { value: LP.renderer.getPixelRatio() }, uVis: { value: 1 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase;',
        'uniform float uTime; uniform float uPR; uniform float uVis; varying vec3 vC; varying float vA;',
        'void main(){ vC = aColor; float tw = 0.65 + 0.35*sin(uTime*(1.2+aPhase*2.0) + aPhase*40.0); vA = tw*uVis;',
        ' gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize = aSize*uPR*(0.85+0.3*tw); }'
      ].join('\n'),
      fragmentShader:
        'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = pow(clamp(1.0-d,0.0,1.0),1.8); gl_FragColor = vec4(vC*(0.8+0.6*a), a*vA); }',
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = -9;
    return pts;
  }

  // ---------- 装饰：火山、石头、草丛 ----------
  function buildDecor(group) {
    const rockMat = LP.clay(0xb7a6a0, { rim: 0.25 });
    const volMat = LP.clay(0x9d7f78, { rim: 0.3 });
    const craterMat = LP.clay(0x4a3438, { rim: 0.1 });
    const grassMat = LP.clay(0x8fb377, { rim: 0.35, rimColor: 0xf4ffd8 });

    LP.LAYOUT.volcanoes.forEach(function (d, i) {
      const g = new THREE.Group();
      const s = i === 0 ? 1 : 0.75;
      const cone = LP.mesh(new THREE.CylinderGeometry(0.035 * s, 0.12 * s, 0.11 * s, 7), volMat);
      cone.position.y = 0.05 * s;
      const crater = LP.mesh(new THREE.CylinderGeometry(0.026 * s, 0.026 * s, 0.01, 7), craterMat, { noCast: true });
      crater.position.y = 0.104 * s;
      g.add(cone, crater);
      LP.placeOnSurface(g, d, -0.01, i * 1.3);
      group.add(g);
    });
    LP.LAYOUT.rocks.forEach(function (d, i) {
      const r = LP.mesh(new THREE.DodecahedronGeometry(0.035 + (i % 3) * 0.012, 0), rockMat);
      r.scale.set(1.2, 0.7, 1);
      LP.placeOnSurface(r, d, 0.008, i * 0.9);
      group.add(r);
    });
    const bladeGeo = new THREE.ConeGeometry(0.012, 0.07, 4);
    bladeGeo.translate(0, 0.035, 0);
    LP.LAYOUT.tufts.forEach(function (d, i) {
      const g = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const b = LP.mesh(bladeGeo, grassMat);
        b.position.set(Math.cos(k * 1.7 + i) * 0.018, 0, Math.sin(k * 1.7 + i) * 0.018);
        b.rotation.set((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6);
        b.scale.y = 0.7 + Math.random() * 0.6;
        g.add(b);
      }
      LP.placeOnSurface(g, d, -0.005, i);
      group.add(g);
    });
    // 狐狸身旁的一小簇金黄麦穗
    const wheatMat = LP.clay(0xe8be62, { rim: 0.4, rimColor: 0xfff3c4 });
    const wheatG = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const stalk = LP.mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.11, 4), wheatMat);
      stalk.position.set(Math.cos(k * 1.1) * 0.035, 0.055, Math.sin(k * 1.1) * 0.035);
      stalk.rotation.set((k % 3 - 1) * 0.14, 0, ((k + 1) % 3 - 1) * 0.14);
      const ear = LP.mesh(new THREE.ConeGeometry(0.010, 0.036, 5), wheatMat);
      ear.position.y = 0.062;
      stalk.add(ear);
      wheatG.add(stalk);
    }
    LP.placeUpright(wheatG, LP.dir(-0.47, 0.76, 0.44), -0.018, 0.4);
    group.add(wheatG);
  }

  // ---------- 总装 ----------
  LP.buildWorld = function (scene) {
    const lights = buildLights(scene);
    const sky = buildSky();
    const stars = buildStars(sky.material.uniforms.uBandN.value);
    const planet = buildPlanet();
    const halo = buildHalo();
    const decor = new THREE.Group();
    buildDecor(decor);
    scene.add(sky, stars, planet, halo, decor);

    const world = {
      lights: lights, sky: sky, stars: stars, planet: planet, halo: halo, decor: decor,
      update: function (t) {
        stars.material.uniforms.uTime.value = t;
        halo.material.uniforms.uStr.value = 0.5 + 0.05 * Math.sin(t * 0.8);
        sky.rotation.y = t * 0.004; // 天球极缓自转
        stars.rotation.y = t * 0.004;
      }
    };
    LP.world = world;
    return world;
  };
})();
