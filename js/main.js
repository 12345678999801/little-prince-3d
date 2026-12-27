/* main.js —— 启动、主循环、帧率统计 */
(function () {
  'use strict';
  const LP = window.LP;

  function boot() {
    const app = document.getElementById('app');
    const ctx = LP.initRenderer(app);
    const world = LP.buildWorld(ctx.scene);

    // 小王子站在星球顶部，面向默认相机方向（贴地站直）
    const prince = LP.createPrince();
    LP.placeUpright(prince, LP.LAYOUT.prince, 0, 0.55);
    ctx.scene.add(prince);
    LP.prince = prince;

    // 脚下柔光（星球着色器内的光池 0）
    LP.setPool(0, LP.LAYOUT.prince, 0.32, 0xffd59a);
    world.lights.sun.target.position.set(0, 0, 0);

    const cam = LP.OrbitCam(ctx.camera, ctx.renderer.domElement);
    LP.cam = cam;

    const ui = LP.initUI();
    const game = LP.initGame(ctx, world, cam);
    if (LP.initNailong) LP.initNailong(ctx);

    // 帧率统计
    const fpsEl = document.getElementById('fps');
    const stats = (LP.stats = { fps: 0, min: Infinity, samples: [] });
    let frames = 0, acc = 0;
    function tickFps(dt) {
      frames++;
      acc += dt;
      if (acc >= 0.5) {
        stats.fps = Math.round(frames / acc);
        stats.samples.push(stats.fps);
        if (stats.samples.length > 2) stats.min = Math.min(stats.min, stats.fps);
        fpsEl.textContent = stats.fps + ' fps';
        frames = 0;
        acc = 0;
      }
    }

    const clock = new THREE.Clock();
    let t = 0;
    function frame() {
      requestAnimationFrame(frame);
      const dt = Math.min(clock.getDelta(), 0.05);
      t += dt;
      world.update(t, dt);
      prince.userData.update(t, dt);
      game.update(t, dt);
      cam.update(dt);
      ui.update(ctx.camera);
      ctx.renderer.render(ctx.scene, ctx.camera);
      tickFps(dt);
    }
    frame();

    LP.selfTestTextures(ctx.renderer).then(function (ok) {
      console.log('[LP] 贴图自检 ' + ok + '/9 通过');
    });

    setTimeout(function () {
      const info = ctx.renderer.info.render;
      const gl = ctx.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';
      console.log('[LP] P2 就绪 | draw calls=' + info.calls + ' | 三角面=' + info.triangles + ' | GPU=' + gpu);
    }, 3000);

    setTimeout(function () {
      const s = stats.samples.slice(2);
      const avg = s.length ? Math.round(s.reduce(function (a, b) { return a + b; }, 0) / s.length) : 0;
      console.log('[LP] 帧率 平均=' + avg + ' 最低=' + (s.length ? Math.min.apply(null, s) : 0) + ' 采样=' + s.join(','));
    }, 8000);

    const loading = document.getElementById('loading');
    loading.classList.add('hide');
    setTimeout(function () { loading.remove(); }, 900);
  }

  window.addEventListener('error', function (e) {
    console.error('[LP] 运行错误', e.message);
  });

  const loadingTextEl = document.getElementById('loading-text') || document.getElementById('loading');
  if (!window.THREE) {
    if (loadingTextEl) loadingTextEl.textContent = '未能加载 3D 引擎，请点击右上角用浏览器打开';
    console.error('[LP] THREE 未加载');
  } else {
    try {
      boot();
    } catch (err) {
      if (loadingTextEl) loadingTextEl.textContent = '当前预览环境不支持 WebGL，请点击右上角用浏览器打开';
      const tip = document.getElementById('wx-tip');
      const corner = document.getElementById('wx-corner');
      if (tip) { tip.style.opacity = '1'; tip.style.animation = 'none'; }
      if (corner) { corner.style.opacity = '1'; corner.style.animation = 'none'; }
      console.error('[LP] 启动失败', err);
    }
  }
})();
