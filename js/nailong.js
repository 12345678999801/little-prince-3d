/* nailong.js —— 彩蛋：黏土定格风「奶龙蛋」（受 LP.FLAGS.nailongEgg 完整开关控制，完全独立于主线） */
(function () {
  'use strict';
  const LP = (window.LP = window.LP || {});
  const NOOP = function () {};

  // 开关定义：默认开启；运行时在控制台设为 false 也会立即卸载全部网格、气泡、手账记录与事件
  const _flags = { nailongEgg: true };
  if (LP.FLAGS && typeof LP.FLAGS.nailongEgg === 'boolean') _flags.nailongEgg = LP.FLAGS.nailongEgg;
  LP.FLAGS = LP.FLAGS || {};

  // ---------- WebAudio 合成短促下滑「齁」滑音（380ms，峰值音量 0.15） ----------
  let _ac = null;
  function playHouSound() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      if (!_ac) _ac = new AC();
      if (_ac.state === 'suspended') _ac.resume();
      const now = _ac.currentTime;
      const dur = 0.38;

      const osc = _ac.createOscillator();
      const sub = _ac.createOscillator();
      const filter = _ac.createBiquadFilter();
      const gain = _ac.createGain();

      // 略带鼻音共鸣的三角波 + 正弦底音，从 285Hz 短促下滑到 112Hz
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(285, now);
      osc.frequency.exponentialRampToValueAtTime(112, now + dur * 0.92);

      sub.type = 'sine';
      sub.frequency.setValueAtTime(142, now);
      sub.frequency.exponentialRampToValueAtTime(68, now + dur * 0.92);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + dur);
      filter.Q.setValueAtTime(2.2, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.032);
      gain.gain.setValueAtTime(0.135, now + 0.11);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain);
      gain.connect(_ac.destination);

      osc.start(now);
      sub.start(now);
      osc.stop(now + dur + 0.02);
      sub.stop(now + dur + 0.02);
    } catch (_) {}
  }

  // ---------- 低多边形哑光黏土蛋形几何体（底在 y=0，顶在 y=height） ----------
  function createEggGeo(height, radius, segU, segV) {
    const base = new THREE.SphereGeometry(1, segU || 14, segV || 10);
    const geo = base.toNonIndexed();
    base.dispose();
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const taper = 1.0 - 0.19 * y - 0.06 * y * y;
      pos.setXYZ(i, x * radius * taper, (y + 1) * 0.5 * height, z * radius * taper);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // ---------- 锯齿边缘下半截奶白蛋壳（高度约 0..shellH） ----------
  function createBottomShellGeo(shellH, rBot, rTop, segs) {
    const geo = new THREE.CylinderGeometry(rTop, rBot, shellH, segs, 2, false).toNonIndexed();
    geo.translate(0, shellH * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y > shellH * 0.82) {
        const ang = Math.atan2(z, x);
        const tooth = Math.sin(ang * 7) * 0.0055 + Math.cos(ang * 5) * 0.003;
        pos.setY(i, y + tooth);
      } else if (y < shellH * 0.18) {
        pos.setXYZ(i, x * 0.72, y, z * 0.72);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // ---------- 锯齿边缘上半截歪扣蛋壳帽 ----------
  function createHatShellGeo(r, segs) {
    const base = new THREE.SphereGeometry(r, segs, 6, 0, Math.PI * 2, 0, Math.PI * 0.48);
    const geo = base.toNonIndexed();
    base.dispose();
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (y < r * 0.22) {
        const ang = Math.atan2(z, x);
        pos.setY(i, y + Math.sin(ang * 6 + 0.8) * 0.005);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // 统计某个 Group 内的总三角面数与可见 Mesh 数
  function countGeometryStats(root) {
    let tris = 0, meshes = 0;
    root.traverse(function (o) {
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        const c = g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
        if (o.material && o.material.colorWrite !== false) {
          tris += c;
          meshes++;
        }
      }
    });
    return { triangles: Math.round(tris), meshes: meshes };
  }

  // ---------- 构建彩蛋实例 ----------
  LP.initNailong = function (ctx) {
    const scene = ctx.scene;
    // 星球背面、狐狸麦地后方的一丛草位置（距出生点直线距离约 1.36 > 1.2，开局不会误触发首次晃动）
    const NEST_DIR = LP.dir(-0.58, 0.36, -0.73);

    // 哑光黏土材质：亮黄 #FFD23F，温润奶米白蛋壳，拒绝高光塑料感
    const yellowMat = LP.clay(0xffd23f, { roughness: 0.95, rim: 0.24, rimColor: 0xfff1be });
    const shellMat = LP.clay(0xf3ead6, { roughness: 0.94, rim: 0.20, rimColor: 0xfffaf0 });
    const darkMat = LP.clay(0x221b24, { roughness: 0.92, rim: 0.04 });
    const crackMat = LP.clay(0x54443b, { roughness: 0.96, rim: 0 });
    const nestSoilMat = LP.clay(0xa98e73, { roughness: 0.95, rim: 0.14 });
    const grassMat = LP.clay(0x8fae6e, { roughness: 0.94, rim: 0.26, rimColor: 0xecffd2 });

    let container = null;
    let nestGroup = null, eggPivot = null, eggCore = null, bottomShell = null, hatShell = null;
    let hitMesh = null, miniGroup = null, miniBody = null, miniHeadPivot = null;
    let miniArms = [], cracks = [];

    const st = {
      mounted: false,
      wobbledOnce: false,
      wobbleT: -1,
      joltT: -1,
      clicks: 0,
      hatched: false,
      hatchT: 0,
      hatLandPos: new THREE.Vector3(),
      hatStartPos: new THREE.Vector3(),
      followDir: NEST_DIR.clone(),
      followYaw: 0.4,
      hopPhase: 0,
      moving: false,
      tiltTimer: 1.4,
      tiltAngle: 0,
      tiltGoal: 0
    };

    function buildAll() {
      container = new THREE.Group();
      container.name = 'nailongEasterEgg';

      // 1. 窝点（世界 Y 轴朝上）与逐株贴地竖直的草丛
      const frontYaw = Math.atan2(NEST_DIR.x, NEST_DIR.z);
      nestGroup = new THREE.Group();
      LP.placeUpright(nestGroup, NEST_DIR, -0.022, frontYaw);
      container.add(nestGroup);

      // 扁平埋土窝垫：完全收在下半蛋壳下方，只填补斜坡微小缝隙，不露出突兀墩子
      const nestPad = LP.mesh(new THREE.CylinderGeometry(0.038, 0.046, 0.034, 12), nestSoilMat);
      nestPad.position.y = -0.017;
      nestGroup.add(nestPad);

      // 围绕 NEST_DIR 在球面切向平面计算每株草的真实球面方向，再逐株 LP.placeUpright 贴地竖直种植
      const tangentRight = new THREE.Vector3(0, 1, 0).cross(NEST_DIR);
      if (tangentRight.lengthSq() < 1e-6) tangentRight.set(1, 0, 0);
      tangentRight.normalize();
      const tangentUp = NEST_DIR.clone().cross(tangentRight).normalize();
      const bladeGeo = new THREE.ConeGeometry(0.014, 0.095, 4);
      bladeGeo.translate(0, 0.047, 0);
      const bladeDirs = [];
      // 朝向外侧水平方向（投影在相机正前方）
      const outFront = new THREE.Vector3(NEST_DIR.x, 0, NEST_DIR.z).normalize();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.18;
        const radAng = (i % 2 ? 0.072 : 0.060);
        const offset = tangentRight.clone().multiplyScalar(Math.cos(a) * radAng)
          .addScaledVector(tangentUp, Math.sin(a) * radAng);
        const bladeDir = NEST_DIR.clone().add(offset).normalize();
        // 计算该株草相对蛋体在水平面向外侧（相机侧）的投影，正对相机侧的两株压矮以免挡脸和裂纹
        const hOff = bladeDir.clone().sub(NEST_DIR);
        hOff.y = 0;
        const frontDot = hOff.lengthSq() > 1e-8 ? hOff.normalize().dot(outFront) : 0;
        bladeDirs.push({ dir: bladeDir, frontDot: frontDot, ang: a, idx: i });
      }
      // 挑出最靠近正前方外侧的 2 株压矮为 0.45，其余 0.85~1.15
      const sortedFront = bladeDirs.slice().sort(function (p, q) { return q.frontDot - p.frontDot; });
      const shortSet = [sortedFront[0].idx, sortedFront[1].idx];
      for (let i = 0; i < bladeDirs.length; i++) {
        const bd = bladeDirs[i];
        const b = LP.mesh(bladeGeo, grassMat);
        LP.placeUpright(b, bd.dir, -0.012, bd.ang);
        const isFront = shortSet.indexOf(bd.idx) !== -1;
        b.scale.y = isFront ? 0.45 : (0.85 + (bd.idx % 3) * 0.15);
        container.add(b);
      }

      // 2. 奶龙蛋枢轴（高 0.12 单位，绕底部左右晃动 ±6°）
      eggPivot = new THREE.Group();
      nestGroup.add(eggPivot);

      // 下半截奶白色蛋壳 + 4 道不规则裂纹（略收低高度至 0.050，完整露出偏上的微笑弧线）
      bottomShell = LP.mesh(createBottomShellGeo(0.050, 0.038, 0.049, 14), shellMat);
      eggPivot.add(bottomShell);

      cracks = [];
      const crackAngles = [-0.52, 0.08, 0.68, 2.25];
      for (let i = 0; i < 4; i++) {
        const ang = crackAngles[i];
        const cg = new THREE.Group();
        const rSurface = 0.0485;
        cg.position.set(Math.sin(ang) * rSurface, 0.045, Math.cos(ang) * rSurface);
        cg.rotation.order = 'YXZ';
        cg.rotation.y = ang;
        cg.rotation.x = 0.22; // 贴合下半截蛋壳斜壁锥度
        // 两段折线构成一道不规则锯齿裂纹
        const seg1 = LP.mesh(new THREE.BoxGeometry(0.0028, 0.015, 0.0032), crackMat, { noCast: true });
        seg1.position.set(0.001, -0.006, 0);
        seg1.rotation.z = 0.22 * (i % 2 ? 1 : -1);
        const seg2 = LP.mesh(new THREE.BoxGeometry(0.0028, 0.014, 0.0032), crackMat, { noCast: true });
        seg2.position.set(-0.0012, -0.018, 0);
        seg2.rotation.z = -0.28 * (i % 2 ? 1 : -1);
        cg.add(seg1, seg2);
        eggPivot.add(cg);
        cracks.push(cg);
      }

      // 亮黄蛋体（高 0.12）+ 两颗大黑圆眼（直径 = 0.12 * 0.18 = 0.0216）+ 偏上细微笑弧线
      eggCore = new THREE.Group();
      const eggMesh = LP.mesh(createEggGeo(0.12, 0.045, 14, 10), yellowMat);
      eggCore.add(eggMesh);

      const eyeR = (0.12 * 0.18) * 0.5; // 半径 0.0108
      const eyeGeo = new THREE.IcosahedronGeometry(eyeR, 1);
      [-1, 1].forEach(function (s) {
        const eye = LP.mesh(eyeGeo, darkMat, { noCast: true });
        eye.scale.set(1, 1, 0.62);
        eye.position.set(0.0165 * s, 0.082, 0.0365);
        eggCore.add(eye);
      });
      const smileGeo = new THREE.TorusGeometry(0.0086, 0.0019, 5, 12, Math.PI * 0.76);
      const smile = LP.mesh(smileGeo, darkMat, { noCast: true });
      smile.position.set(0, 0.068, 0.0425);
      smile.rotation.set(-0.18, 0, Math.PI * 1.12);
      eggCore.add(smile);
      eggPivot.add(eggCore);

      // 上半截奶白色蛋壳帽（歪斜扣在头上，双面材质避免弹飞翻转时背面剔除不可见）
      const hatMat = LP.clay(0xf3ead6, { roughness: 0.94, rim: 0.20, rimColor: 0xfffaf0 });
      hatMat.side = THREE.DoubleSide;
      hatShell = LP.mesh(createHatShellGeo(0.040, 14), hatMat);
      hatShell.position.set(0.012, 0.097, -0.004);
      hatShell.rotation.set(-0.18, 0.18, -0.40);
      eggPivot.add(hatShell);

      // 专用不可见球形拾取体（仅未孵化时参与点击，不影响玫瑰/狐狸）
      const hitMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 });
      hitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hitMat);
      hitMesh.position.y = 0.07;
      hitMesh.castShadow = false;
      hitMesh.receiveShadow = false;
      hitMesh.userData.actorKey = 'nailong';
      nestGroup.add(hitMesh);

      // 3. 孵化后的迷你奶龙（高 0.09 单位，蛋形身体 + 两眼 + 微笑 + 两只小短爪，世界 Y 轴朝上）
      miniGroup = new THREE.Group();
      miniGroup.name = 'miniNailong';
      miniGroup.visible = false;
      miniBody = new THREE.Group();
      miniGroup.add(miniBody);

      miniHeadPivot = new THREE.Group(); // 用于停下时偶尔歪头
      miniHeadPivot.position.y = 0.006;
      miniBody.add(miniHeadPivot);

      const mEgg = LP.mesh(createEggGeo(0.084, 0.034, 13, 9), yellowMat); // 0.006 + 0.084 = 总高 0.090 单位
      miniHeadPivot.add(mEgg);

      // 小短脚与小尾尖
      [-1, 1].forEach(function (s) {
        const foot = LP.mesh(new THREE.IcosahedronGeometry(0.009, 1), yellowMat);
        foot.scale.set(0.95, 0.65, 1.3);
        foot.position.set(0.014 * s, 0.006, 0.006);
        miniBody.add(foot);
      });
      const tailBump = LP.mesh(new THREE.ConeGeometry(0.010, 0.020, 5), yellowMat);
      tailBump.rotation.x = -Math.PI * 0.45;
      tailBump.position.set(0, 0.020, -0.032);
      miniHeadPivot.add(tailBump);

      // 迷你奶龙两颗黑圆眼 + 微笑
      const mEyeGeo = new THREE.IcosahedronGeometry((0.09 * 0.18) * 0.5, 1);
      [-1, 1].forEach(function (s) {
        const eye = LP.mesh(mEyeGeo, darkMat, { noCast: true });
        eye.scale.set(1, 1, 0.62);
        eye.position.set(0.013 * s, 0.056, 0.027);
        miniHeadPivot.add(eye);
      });
      const mSmile = LP.mesh(new THREE.TorusGeometry(0.0064, 0.0015, 5, 10, Math.PI * 0.76), darkMat, { noCast: true });
      mSmile.position.set(0, 0.047, 0.0325);
      mSmile.rotation.set(-0.18, 0, Math.PI * 1.12);
      miniHeadPivot.add(mSmile);

      // 两只小短爪
      miniArms = [];
      [-1, 1].forEach(function (s) {
        const sh = new THREE.Group();
        sh.position.set(0.030 * s, 0.045, 0.008);
        const paw = LP.mesh(new THREE.IcosahedronGeometry(0.0095, 1), yellowMat);
        paw.scale.set(0.85, 0.75, 1.45);
        paw.position.set(0.005 * s, -0.002, 0.008);
        sh.add(paw);
        sh.rotation.z = -0.35 * s;
        miniHeadPivot.add(sh);
        miniArms.push(sh);
      });

      LP.placeUpright(miniGroup, NEST_DIR, -0.006, -2.35);
      container.add(miniGroup);
    }

    function applyCrackStage(c) {
      for (let i = 0; i < cracks.length; i++) {
        cracks[i].scale.set(1 + c * 1.15, 1 + c * 0.40, 1);
      }
      if (hatShell && !st.hatched) {
        hatShell.rotation.z = -0.32 - c * 0.14;
        hatShell.position.y = 0.095 + c * 0.004;
      }
    }

    function mount() {
      if (st.mounted) return;
      if (!container) buildAll();
      scene.add(container);
      st.mounted = true;
      if (st.clicks > 0 && LP.ui && LP.ui.setEasterNote) {
        LP.ui.setEasterNote('nailong', '捡到一枚奶蛋');
      }
    }

    function unmount() {
      if (!st.mounted) return;
      if (container && container.parent) container.parent.remove(container);
      st.mounted = false;
      if (LP.ui) {
        if (LP.ui.state && LP.ui.state.actorKey === 'nailong') LP.ui.hideBubble();
        if (LP.ui.removeEasterNote) LP.ui.removeEasterNote('nailong');
      }
    }

    // 绑定动态开关 LP.FLAGS.nailongEgg
    Object.defineProperty(LP.FLAGS, 'nailongEgg', {
      configurable: true,
      enumerable: true,
      get: function () { return _flags.nailongEgg; },
      set: function (v) {
        _flags.nailongEgg = !!v;
        if (_flags.nailongEgg) mount();
        else unmount();
      }
    });

    function onClick() {
      if (!st.mounted || st.hatched) return;
      st.clicks++;
      playHouSound();
      if (LP.ui && LP.ui.setEasterNote) LP.ui.setEasterNote('nailong', '捡到一枚奶蛋');

      if (st.clicks < 3) {
        applyCrackStage(st.clicks);
        st.joltT = 0;
        if (LP.ui && LP.ui.showBubbleAt) LP.ui.showBubbleAt(nestGroup, '', '齁。', 0.18, 'nailong');
      } else {
        // 第 3 次点击：完全孵化！上半蛋壳弹开落地，迷你奶龙跳出原地蹦两下
        st.hatched = true;
        st.hatchT = 0;
        eggCore.visible = false;
        hitMesh.visible = false;

        // 把弹飞的上半蛋壳挂到 container 世界空间，沿镜头右上方侧向抛物线弹开并落地
        container.updateMatrixWorld(true);
        st.hatStartPos.setFromMatrixPosition(hatShell.matrixWorld);
        container.attach(hatShell);
        const rightSide = new THREE.Vector3(0, 1, 0).cross(NEST_DIR).normalize();
        const sideDir = NEST_DIR.clone().addScaledVector(rightSide, -0.22).normalize();
        LP.surfacePoint(sideDir, 0.018, st.hatLandPos);

        st.followDir.copy(NEST_DIR);
        // 孵化瞬间正对背侧外景相机展示大眼、微笑与扑腾小短爪；原地蹦两下后再转向小王子跟随
        st.followYaw = Math.atan2(NEST_DIR.x, NEST_DIR.z);
        LP.placeUpright(miniGroup, st.followDir, -0.006, st.followYaw);
        miniGroup.visible = true;

        if (LP.ui && LP.ui.showBubbleAt) LP.ui.showBubbleAt(miniGroup, '', '齁。', 0.16, 'nailong');
      }
    }

    const _norm = new THREE.Vector3(), _toCam = new THREE.Vector3();
    const _stepAxis = new THREE.Vector3(), _tmp = new THREE.Vector3();

    function tryPick(ray, camera) {
      if (!st.mounted || !_flags.nailongEgg || st.hatched || !hitMesh) return null;
      const h = ray.intersectObject(hitMesh, false)[0];
      if (!h) return null;
      _norm.copy(nestGroup.position).normalize();
      _toCam.copy(camera.position).sub(nestGroup.position).normalize();
      if (_norm.dot(_toCam) <= 0) return null;
      return {
        hit: 'nailong',
        name: 'nailong',
        actor: nestGroup,
        object: h.object,
        point: h.point.clone(),
        distance: h.distance
      };
    }

    function update(t, dt) {
      if (!st.mounted || !_flags.nailongEgg) return;
      const prince = LP.prince;

      if (!st.hatched) {
        // 行为 1：小王子走到 1.2 单位内，蛋左右晃两下（0.3s，±6°），只触发一次
        if (!st.wobbledOnce && prince.position.distanceTo(nestGroup.position) <= 1.2) {
          st.wobbledOnce = true;
          st.wobbleT = 0;
        }
        let rotZ = 0;
        if (st.wobbleT >= 0) {
          st.wobbleT += dt;
          if (st.wobbleT < 0.3) {
            rotZ += Math.sin((st.wobbleT / 0.3) * Math.PI * 4) * ((6 * Math.PI) / 180);
          } else {
            st.wobbleT = -1;
          }
        }
        if (st.joltT >= 0) {
          st.joltT += dt;
          if (st.joltT < 0.24) {
            rotZ += Math.sin((st.joltT / 0.24) * Math.PI * 3) * 0.13 * (1 - st.joltT / 0.24);
          } else {
            st.joltT = -1;
          }
        }
        eggPivot.rotation.z = rotZ;
        return;
      }

      // 孵化动画：上半蛋壳沿球面外侧法线高抛落地 + 迷你奶龙原地蹦两下（0..0.84s）
      if (st.hatchT < 1.2) {
        st.hatchT += dt;
        const pHat = Math.min(st.hatchT / 0.62, 1);
        hatShell.position.lerpVectors(st.hatStartPos, st.hatLandPos, pHat);
        _tmp.copy(hatShell.position).normalize();
        hatShell.position.addScaledVector(_tmp, Math.sin(pHat * Math.PI) * 0.16);
        hatShell.position.y += Math.sin(pHat * Math.PI) * 0.08;
        hatShell.rotation.z = -0.55 - pHat * 2.1;
        hatShell.rotation.x = -0.14 + pHat * 0.45;
      }

      if (st.hatchT < 0.84) {
        // 原地蹦两下
        const hopP = st.hatchT / 0.84;
        const bounce = Math.abs(Math.sin(hopP * Math.PI * 2)) * 0.075;
        miniBody.position.y = bounce;
        miniArms[0].rotation.z = -0.35 - bounce * 9;
        miniArms[1].rotation.z = 0.35 + bounce * 9;
        return;
      }

      // 行为 4：以 0.45 单位距离跟在小王子身后（世界 Y 轴朝上），走路弹跳，停下偶尔歪头
      const dist = miniGroup.position.distanceTo(prince.position);
      const FOLLOW_DIST = 0.45;
      if (dist > FOLLOW_DIST + 0.035) {
        st.moving = true;
        const princeDir = LP.game.walker.dir;
        const ang = st.followDir.angleTo(princeDir);
        _stepAxis.crossVectors(st.followDir, princeDir);
        if (_stepAxis.lengthSq() > 1e-7 && ang > 0.002) {
          _stepAxis.normalize();
          const wantMove = Math.min(dist - FOLLOW_DIST, 1.12 * dt);
          const stepAng = Math.min(ang, wantMove / LP.PLANET_R);
          const prevPos = _tmp.copy(miniGroup.position);
          st.followDir.applyAxisAngle(_stepAxis, stepAng).normalize();
          if (LP.game.clampWalkDir) st.followDir.copy(LP.game.clampWalkDir(st.followDir));
          LP.placeUpright(miniGroup, st.followDir, -0.006, st.followYaw);
          const dx = miniGroup.position.x - prevPos.x, dz = miniGroup.position.z - prevPos.z;
          if (dx * dx + dz * dz > 1e-7) {
            const targetYaw = Math.atan2(dx, dz);
            let dy = ((targetYaw - st.followYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
            st.followYaw += dy * (1 - Math.exp(-dt * 12));
            miniGroup.quaternion.setFromAxisAngle(LP.UP, st.followYaw);
          }
        }
        st.hopPhase += dt * 15;
        const hop = Math.abs(Math.sin(st.hopPhase)) * 0.022;
        miniBody.position.y = hop;
        miniHeadPivot.rotation.z *= 0.85;
        miniArms[0].rotation.z = -0.35 - hop * 10;
        miniArms[1].rotation.z = 0.35 + hop * 10;
      } else {
        st.moving = false;
        miniBody.position.y *= 0.8;
        // 面向小王子并偶尔歪头
        const dx = prince.position.x - miniGroup.position.x, dz = prince.position.z - miniGroup.position.z;
        if (dx * dx + dz * dz > 1e-5) {
          const targetYaw = Math.atan2(dx, dz);
          let dy = ((targetYaw - st.followYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          st.followYaw += dy * (1 - Math.exp(-dt * 6));
          miniGroup.quaternion.setFromAxisAngle(LP.UP, st.followYaw);
        }
        st.tiltTimer -= dt;
        if (st.tiltTimer <= 0) {
          st.tiltGoal = Math.abs(st.tiltGoal) > 0.05 ? 0 : (Math.random() < 0.5 ? -0.22 : 0.22);
          st.tiltTimer = Math.abs(st.tiltGoal) > 0.05 ? 0.95 : (1.8 + Math.random() * 1.4);
        }
        st.tiltAngle += (st.tiltGoal - st.tiltAngle) * (1 - Math.exp(-dt * 9));
        miniHeadPivot.rotation.z = st.tiltAngle;
        miniArms[0].rotation.z = -0.32;
        miniArms[1].rotation.z = 0.32;
      }
    }

    if (_flags.nailongEgg) mount();

    LP.nailong = {
      NEST_DIR: NEST_DIR,
      state: st,
      onClick: onClick,
      tryPick: tryPick,
      update: update,
      getNest: function () { return nestGroup; },
      getMini: function () { return miniGroup; },
      getHat: function () { return hatShell; },
      getStats: function () { return container ? countGeometryStats(container) : { triangles: 0, meshes: 0 }; }
    };
    return LP.nailong;
  };
})();
