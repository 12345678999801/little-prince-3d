/* game.js —— 球面行走、点击淡金环高亮、1.5 单位最近交互高亮、射线拾取与 LP.debug.pick */
(function () {
  'use strict';
  const LP = window.LP;

  const ARRIVE_TOL = 0.08;     // 到达容差要求 <= 0.08 单位（实际收敛到 ~0.02）
  const STOP_DIST = 0.022;
  const NEAR_RANGE = 1.5;      // 靠近高亮触发半径 1.5 单位
  const RING_FADE = 1.2;       // 目标细环 1.2 秒内淡出
  const MAX_LAT_RAD = (55 * Math.PI) / 180; // 可行走倾角上限 ±55°（防止走到地平线斜挂在球边）
  const COS_MAX_LAT = Math.cos(MAX_LAT_RAD);
  const SIN_MAX_LAT = Math.sin(MAX_LAT_RAD);

  // 将超出 ±55° 范围的点击方向沿同一经线推回到 55° 处
  function clampWalkDir(dir) {
    const v = dir.clone().normalize();
    if (v.y < COS_MAX_LAT) {
      const h = Math.hypot(v.x, v.z);
      if (h < 1e-6) v.set(SIN_MAX_LAT, COS_MAX_LAT, 0);
      else v.set((v.x / h) * SIN_MAX_LAT, COS_MAX_LAT, (v.z / h) * SIN_MAX_LAT);
    }
    return v.normalize();
  }

  // ---------- 贴合球面曲率的淡金细环 ----------
  function createSurfaceRing(innerR, outerR, color) {
    const segs = 48;
    const geo = new THREE.RingGeometry(innerR, outerR, segs);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: color || 0xffe49c,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    mesh.visible = false;
    mesh.raycast = function () {};
    return mesh;
  }

  LP.initGame = function (ctx, world, cam) {
    const scene = ctx.scene;
    const prince = LP.prince;

    // 玫瑰与狐狸一律“贴地但站直”（世界 Y 轴朝上，不随球面法线侧挂）；P3 的小灯与星星碎片亦统一使用 LP.placeUpright
    const rose = LP.createRose();
    LP.placeUpright(rose, LP.LAYOUT.rose, -0.006, -0.35);
    scene.add(rose);

    const fox = LP.createFox();
    LP.placeUpright(fox, LP.LAYOUT.fox, -0.018, 0.65);
    scene.add(fox);

    LP.actors = { prince: prince, rose: rose, fox: fox };
    const interactables = (LP.interactables = [rose, fox]);

    // ---------- 目标地面淡金细环（点击脉冲 1.2s 淡出 + 行走期间持续呼吸） ----------
    const stayRing = createSurfaceRing(0.074, 0.085, 0xf7c35c);
    const pulseRing = createSurfaceRing(0.086, 0.095, 0xffd77a);
    scene.add(stayRing, pulseRing);

    const ringState = { active: false, dir: new THREE.Vector3(0, 1, 0), fadeAge: 0, pulseAge: 99 };
    function triggerRing(dir) {
      ringState.active = true;
      ringState.dir.copy(dir).normalize();
      ringState.fadeAge = 0;
      ringState.pulseAge = 0;
      LP.placeOnSurface(stayRing, ringState.dir, 0.014, 0);
      LP.placeOnSurface(pulseRing, ringState.dir, 0.015, 0);
      stayRing.visible = true;
      pulseRing.visible = true;
    }

    function updateRing(dt, t, walking) {
      // 外层点击涟漪：始终在 1.2 秒内淡出
      if (ringState.pulseAge < RING_FADE) {
        ringState.pulseAge += dt;
        const p = Math.min(ringState.pulseAge / RING_FADE, 1);
        pulseRing.scale.setScalar(1 + p * 0.85);
        pulseRing.material.opacity = (1 - p) * (1 - p) * 0.8;
        if (p >= 1) pulseRing.visible = false;
      }
      if (!ringState.active) return;
      if (walking) {
        // 小人走过去的过程中环保持呼吸
        ringState.fadeAge = 0;
        const b = 0.5 + 0.5 * Math.sin(t * 7.2);
        stayRing.scale.setScalar(0.95 + 0.12 * b);
        stayRing.material.opacity = 0.42 + 0.34 * b;
      } else {
        // 到达（或原地点击）后 1.2 秒内平滑淡出
        ringState.fadeAge += dt;
        const f = Math.min(ringState.fadeAge / RING_FADE, 1);
        stayRing.scale.setScalar(1 + f * 0.22);
        stayRing.material.opacity = (1 - f) * 0.62;
        if (f >= 1) {
          stayRing.visible = false;
          ringState.active = false;
        }
      }
    }

    // ---------- 小王子球面行走 ----------
    const curDir = LP.LAYOUT.prince.clone().normalize();
    // 初始朝向：与 main.js 里的 yaw=0.55 对齐
    const curFwd = new THREE.Vector3(Math.sin(0.55), 0, Math.cos(0.55)).normalize();
    const walker = {
      dir: curDir,
      fwd: curFwd,
      goalDir: new THREE.Vector3(),
      goalPoint: new THREE.Vector3(),
      walking: false,
      speed: 1.12
    };

    const _axis = new THREE.Vector3(), _tan = new THREE.Vector3(), _right = new THREE.Vector3();
    const _mat = new THREE.Matrix4(), _ortho = new THREE.Vector3();

    function applyPrincePose(dir, fwd) {
      // 脚下贴地位置与脚底光池按球面法线贴合，身子保持世界 Y 轴竖直
      LP.surfacePoint(dir, -0.006, prince.position);
      _tan.set(fwd.x, 0, fwd.z);
      if (_tan.lengthSq() < 1e-6) _tan.set(Math.sin(0.55), 0, Math.cos(0.55));
      _tan.normalize();
      fwd.copy(_tan);
      prince.quaternion.setFromAxisAngle(LP.UP, Math.atan2(_tan.x, _tan.z));
      LP.setPool(0, dir, 0.32, 0xffd59a);
      cam.focus.copy(prince.position).addScaledVector(LP.UP, 0.24);
    }

    function walkTo(worldPoint) {
      walker.goalDir.copy(clampWalkDir(worldPoint));
      LP.surfacePoint(walker.goalDir, 0, walker.goalPoint);
      triggerRing(walker.goalDir);
      const dist = prince.position.distanceTo(walker.goalPoint);
      walker.walking = dist > STOP_DIST;
      prince.userData.state.walking = walker.walking;
    }

    function updateWalker(dt) {
      if (!walker.walking) {
        prince.userData.state.walking = false;
        return;
      }
      const dist = prince.position.distanceTo(walker.goalPoint);
      const ang = walker.dir.angleTo(walker.goalDir);
      if (dist <= STOP_DIST || ang < 0.004) {
        walker.dir.copy(walker.goalDir);
        applyPrincePose(walker.dir, walker.fwd);
        walker.walking = false;
        prince.userData.state.walking = false;
        return;
      }

      // 球面大圆切线轴（若接近对跖点则取任意正交轴）
      _axis.crossVectors(walker.dir, walker.goalDir);
      if (_axis.lengthSq() < 1e-7) {
        _ortho.set(1, 0, 0);
        if (Math.abs(walker.dir.dot(_ortho)) > 0.9) _ortho.set(0, 0, 1);
        _axis.crossVectors(walker.dir, _ortho);
      }
      _axis.normalize();

      const ease = THREE.MathUtils.clamp(dist / 0.24, 0.38, 1.0);
      const stepAng = Math.min(ang, (walker.speed * ease / LP.PLANET_R) * dt);
      walker.dir.applyAxisAngle(_axis, stepAng).normalize();

      // 目标行进切向投影到水平面用于平稳转身，身子始终保持竖直
      _tan.crossVectors(_axis, walker.dir);
      _tan.y = 0;
      if (_tan.lengthSq() > 1e-6) {
        _tan.normalize();
        walker.fwd.lerp(_tan, 1 - Math.exp(-dt * 14));
      }
      applyPrincePose(walker.dir, walker.fwd);

      if (prince.position.distanceTo(walker.goalPoint) <= STOP_DIST) {
        walker.walking = false;
        prince.userData.state.walking = false;
      }
    }

    // ---------- 靠近高亮：1.5 单位内仅高亮最近的一个 ----------
    let nearest = null;
    function updateProximity(dt, t) {
      nearest = null;
      let bestD = NEAR_RANGE;
      for (let i = 0; i < interactables.length; i++) {
        const obj = interactables[i];
        if (!obj.visible) continue;
        const d = prince.position.distanceTo(obj.position);
        if (d <= bestD) {
          bestD = d;
          nearest = obj;
        }
      }
      for (let i = 0; i < interactables.length; i++) {
        const obj = interactables[i];
        if (obj.userData.setHighlight) {
          obj.userData.setHighlight(obj === nearest, dt, t);
        }
      }
    }

    // ---------- 射线拾取（点击与 LP.debug.pick 共用同一套逻辑，并在控制台打印每次返回值） ----------
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const _norm = new THREE.Vector3();
    const _toCam = new THREE.Vector3();

    function pick(x, y) {
      const rect = ctx.renderer.domElement.getBoundingClientRect();
      const w = rect.width || window.innerWidth;
      const h = rect.height || window.innerHeight;
      const px = x !== undefined ? x : rect.left + w * 0.5;
      const py = y !== undefined ? y : rect.top + h * 0.5;
      ndc.set(((px - rect.left) / w) * 2 - 1, -((py - rect.top) / h) * 2 + 1);
      ctx.camera.updateMatrixWorld();
      scene.updateMatrixWorld();
      ray.setFromCamera(ndc, ctx.camera);

      // 1) 按 actorKey 收集交互物命中；只要交互物朝向相机 dot(normal, toCamera) > 0（未被星球正面遮挡），直接返回交互物
      const actorHits = ray.intersectObjects(interactables, true);
      for (let i = 0; i < actorHits.length; i++) {
        const h = actorHits[i];
        let o = h.object, key = null;
        while (o) {
          if (o.userData && (o.userData.actorKey || o.userData.interactable)) {
            key = o.userData.actorKey || o.userData.interactable;
            break;
          }
          o = o.parent;
        }
        const actor = key && LP.actors[key];
        if (actor && actor.visible) {
          _norm.copy(actor.position).normalize();
          _toCam.copy(ctx.camera.position).sub(actor.position).normalize();
          if (_norm.dot(_toCam) > 0) {
            const res = {
              hit: key,
              name: key,
              actor: actor,
              object: h.object,
              point: h.point.clone(),
              distance: h.distance
            };
            console.log('[LP.pick]', { x: Math.round(px), y: Math.round(py), hit: res.hit, distance: +res.distance.toFixed(3) });
            return res;
          }
        }
      }

      // 2) 若彩蛋开启且未遮挡，检测彩蛋（排在玫瑰/狐狸之后，绝不抢占主线交互物）
      if (LP.nailong && LP.FLAGS && LP.FLAGS.nailongEgg) {
        const eggRes = LP.nailong.tryPick(ray, ctx.camera);
        if (eggRes) {
          console.log('[LP.pick]', { x: Math.round(px), y: Math.round(py), hit: eggRes.hit, distance: +eggRes.distance.toFixed(3) });
          return eggRes;
        }
      }

      // 3) 未命中正面交互物时再检测星球地面
      const planetHit = ray.intersectObject(world.planet, false)[0] || null;
      if (planetHit) {
        const res = {
          hit: 'planet',
          name: 'planet',
          actor: null,
          object: planetHit.object,
          point: planetHit.point.clone(),
          distance: planetHit.distance
        };
        console.log('[LP.pick]', { x: Math.round(px), y: Math.round(py), hit: res.hit, distance: +res.distance.toFixed(3) });
        return res;
      }

      const res = { hit: 'sky', name: null, actor: null, object: null, point: null, distance: null };
      console.log('[LP.pick]', { x: Math.round(px), y: Math.round(py), hit: res.hit, distance: null });
      return res;
    }

    cam.onTap = function (e) {
      if (LP.ui && LP.ui.state && LP.ui.state.journalOpen) return;
      const res = pick(e.clientX, e.clientY);
      if (res.hit === 'rose' || res.hit === 'fox') {
        LP.ui.showBubble(res.hit);
      } else if (res.hit === 'nailong' && LP.nailong) {
        LP.nailong.onClick();
      } else if (res.hit === 'planet') {
        walkTo(res.point);
      } else {
        cam.reset();
      }
    };

    // 控制台调试工具：LP.debug.pick(x, y) / LP.debug.screenPos(actor)
    const _sp = new THREE.Vector3();
    LP.debug = {
      pick: pick,
      screenPos: function (target) {
        const obj = typeof target === 'string' ? LP.actors[target] : target;
        if (!obj) return null;
        const lift = obj.name === 'rose' ? 0.17 : (obj.name === 'fox' ? 0.13 : 0.2);
        obj.updateMatrixWorld();
        _sp.set(0, lift, 0).applyMatrix4(obj.matrixWorld).project(ctx.camera);
        return {
          x: Math.round((_sp.x * 0.5 + 0.5) * window.innerWidth),
          y: Math.round((-_sp.y * 0.5 + 0.5) * window.innerHeight),
          ndcZ: _sp.z
        };
      }
    };

    LP.game = {
      walker: walker,
      walkTo: walkTo,
      clampWalkDir: clampWalkDir,
      pick: pick,
      ARRIVE_TOL: ARRIVE_TOL,
      getNearest: function () { return nearest; },
      update: function (t, dt) {
        updateWalker(dt);
        updateRing(dt, t, walker.walking);
        updateProximity(dt, t);
        rose.userData.update(t, dt);
        fox.userData.update(t, dt);
        if (LP.nailong && LP.FLAGS && LP.FLAGS.nailongEgg) LP.nailong.update(t, dt);
      }
    };
    return LP.game;
  };
})();
