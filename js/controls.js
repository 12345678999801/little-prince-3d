/* controls.js —— 轨道相机：拖拽环绕、滚轮缩放、点击（非拖拽）回调、平滑复位 */
(function () {
  'use strict';
  const LP = window.LP;

  LP.OrbitCam = function (camera, dom) {
    // 距离较 P1 (4.9) 拉近约 34% -> 3.24；仰角压低 + 上移默认注视点，星球轮廓落下三分之一且玫瑰与狐狸同屏入画
    const DEF = { theta: 0.55, phi: 1.33, radius: 3.24, baseY: 1.50 };
    const LIM = { phiMin: 0.12, phiMax: Math.PI - 0.12, rMin: 1.45, rMax: 9.0 };
    const cur = { theta: DEF.theta, phi: DEF.phi, radius: DEF.radius };
    const goal = { theta: DEF.theta, phi: DEF.phi, radius: DEF.radius };
    const target = new THREE.Vector3(0, DEF.baseY, 0);
    const base = new THREE.Vector3(0, DEF.baseY, 0);
    const focus = new THREE.Vector3(0, LP.PLANET_R + 0.26, 0); // 放大时的注视点（跟随小王子）
    let drag = null;
    const pointers = new Map();
    let pinchDist = 0, pinched = false;
    const self = { onTap: null, enabled: true, cur: cur, goal: goal, target: target, focus: focus, DEF: DEF };

    // 调试用：URL 末尾 #cam=theta,phi,radius 可直接指定初始视角（用于截图验证）
    const m = /cam=([-\d.]+),([-\d.]+),([-\d.]+)/.exec(window.location.hash);
    if (m) {
      cur.theta = goal.theta = parseFloat(m[1]);
      cur.phi = goal.phi = parseFloat(m[2]);
      cur.radius = goal.radius = parseFloat(m[3]);
    }

    dom.style.touchAction = 'none';

    function getPinchDist() {
      const vals = Array.from(pointers.values());
      if (vals.length < 2) return 0;
      return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
    }

    dom.addEventListener('pointerdown', function (e) {
      if (!self.enabled || (e.button !== 0 && e.pointerType === 'mouse')) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { dom.setPointerCapture(e.pointerId); } catch (_) {}
      if (pointers.size === 1) {
        pinched = false;
        drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, id: e.pointerId };
      } else if (pointers.size === 2) {
        pinched = true;
        drag = null;
        pinchDist = getPinchDist();
      }
    });

    dom.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && self.enabled) {
        const d = getPinchDist();
        if (pinchDist > 8 && d > 8) {
          goal.radius = THREE.MathUtils.clamp(goal.radius * (pinchDist / d), LIM.rMin, LIM.rMax);
        }
        pinchDist = d;
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 7) drag.moved = true;
      if (drag.moved) {
        const k = 2.6 / dom.clientHeight;
        goal.theta -= dx * k * 0.8;
        goal.phi = THREE.MathUtils.clamp(goal.phi - dy * k * 0.8, LIM.phiMin, LIM.phiMax);
      }
    });

    function end(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (!drag || e.pointerId !== drag.id) {
        if (pointers.size === 0) pinched = false;
        return;
      }
      const wasTap = !pinched && !drag.moved && performance.now() - drag.t < 2000;
      drag = null;
      if (pointers.size === 0) pinched = false;
      if (wasTap && self.onTap) self.onTap(e);
    }
    dom.addEventListener('pointerup', end);
    dom.addEventListener('pointercancel', function (e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      drag = null;
      if (pointers.size === 0) pinched = false;
    });

    dom.addEventListener('wheel', function (e) {
      if (!self.enabled) return;
      e.preventDefault();
      const s = Math.exp(e.deltaY * 0.0012);
      goal.radius = THREE.MathUtils.clamp(goal.radius * s, LIM.rMin, LIM.rMax);
    }, { passive: false });

    // 平滑回到默认视角（走最短角度）
    self.reset = function () {
      const twoPi = Math.PI * 2;
      let d = (DEF.theta - goal.theta) % twoPi;
      if (d > Math.PI) d -= twoPi;
      if (d < -Math.PI) d += twoPi;
      goal.theta += d;
      goal.phi = DEF.phi;
      goal.radius = DEF.radius;
    };

    self.update = function (dt) {
      const k = 1 - Math.exp(-dt * 7);
      cur.theta += (goal.theta - cur.theta) * k;
      cur.phi += (goal.phi - cur.phi) * k;
      cur.radius += (goal.radius - cur.radius) * k;
      // 默认视角上移注视点让上方留出银河空间；转到南半球或拉远时平滑回落球心，确保全球可环绕
      const southT = THREE.MathUtils.smoothstep(cur.phi, DEF.phi, 1.82);
      const outT = THREE.MathUtils.smoothstep(cur.radius, DEF.radius, 6.5);
      base.set(0, DEF.baseY * (1 - southT) * (1 - outT * 0.75), 0);
      // 缩放越近，注视点越靠近 focus
      const zt = THREE.MathUtils.clamp((DEF.radius - cur.radius) / (DEF.radius - LIM.rMin), 0, 1);
      target.copy(base).lerp(focus, zt * 0.85);
      const sp = Math.sin(cur.phi);
      camera.position.set(
        target.x + cur.radius * sp * Math.sin(cur.theta),
        target.y + cur.radius * Math.cos(cur.phi),
        target.z + cur.radius * sp * Math.cos(cur.theta)
      );
      // 防止镜头钻进星球
      const minD = LP.PLANET_R + 0.35;
      if (camera.position.length() < minD) camera.position.setLength(minD);
      camera.lookAt(target);
    };

    return self;
  };
})();
