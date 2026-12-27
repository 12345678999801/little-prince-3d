/* core.js —— 命名空间、渲染器、黏土材质、星球表面工具、贴图加载 */
(function () {
  'use strict';
  const LP = (window.LP = window.LP || {});

  LP.PLANET_R = 1.2;
  LP.POOL_N = 9;
  // 关闭旧版色彩管理：十六进制颜色按 sRGB 解释并转线性，避免输出 sRGB 后发白
  if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  LP.UP = new THREE.Vector3(0, 1, 0);

  // ---------- 渲染器 / 场景 / 相机 ----------
  LP.initRenderer = function (container) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.05, 220);

    // 手机竖屏（aspect < 0.82）等比拓宽水平视野，保证狐狸、小王子、玫瑰完整同屏不裁切
    function syncCameraFov() {
      camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      if (camera.aspect < 0.82) {
        const t = Math.tan((40 * Math.PI) / 360) * (0.82 / camera.aspect);
        camera.fov = Math.min(64, (Math.atan(t) * 360) / Math.PI);
      } else {
        camera.fov = 40;
      }
      camera.updateProjectionMatrix();
    }
    syncCameraFov();

    window.addEventListener('resize', function () {
      syncCameraFov();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    LP.renderer = renderer;
    LP.scene = scene;
    LP.camera = camera;
    return { renderer: renderer, scene: scene, camera: camera };
  };

  // ---------- 黏土材质：低多边形平面着色 + 微边缘光 ----------
  // 返回的材质 userData.rimStr / rimColor 可在运行时改（P2 呼吸高亮会用到）
  LP.clay = function (color, opts) {
    opts = opts || {};
    const mat = new THREE.MeshStandardMaterial({
      color: color,
      roughness: opts.roughness !== undefined ? opts.roughness : 0.9,
      metalness: 0,
      flatShading: opts.flat !== false,
      vertexColors: !!opts.vertexColors,
      emissive: new THREE.Color(opts.emissive || 0x000000),
      emissiveIntensity: opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 1,
      transparent: !!opts.transparent,
      opacity: opts.opacity !== undefined ? opts.opacity : 1
    });
    const rimColor = { value: new THREE.Color(opts.rimColor || 0xffe2bd) };
    const rimStr = { value: opts.rim !== undefined ? opts.rim : 0.32 };
    mat.userData.rimColor = rimColor;
    mat.userData.rimStr = rimStr;
    mat.userData.rimBase = rimStr.value;
    // 可选：地面光池（最多 9 个：0 号为角色脚下柔光，1–8 号留给星星小灯）
    const usePools = !!opts.pools;
    const pools = { value: [] }, poolCols = { value: [] };
    if (usePools) {
      for (let i = 0; i < LP.POOL_N; i++) {
        pools.value.push(new THREE.Vector4(0, 1, 0, 0)); // xyz=方向, w=强度
        poolCols.value.push(new THREE.Color(0xffd9a0));
      }
      mat.userData.pools = pools.value;
      mat.userData.poolCols = poolCols.value;
    }
    mat.customProgramCacheKey = function () { return usePools ? 'lp-clay-pool' : 'lp-clay'; };
    mat.onBeforeCompile = function (shader) {
      shader.uniforms.uRimColor = rimColor;
      shader.uniforms.uRimStr = rimStr;
      let extra = '';
      if (usePools) {
        shader.uniforms.uPools = pools;
        shader.uniforms.uPoolCols = poolCols;
        shader.vertexShader = 'varying vec3 vLpW;\n' + shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvLpW = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
        extra =
          'vec3 lpD = normalize(vLpW);\n' +
          'for (int i = 0; i < ' + LP.POOL_N + '; i++) {\n' +
          '  float pd = distance(lpD, uPools[i].xyz);\n' +
          '  outgoingLight += uPoolCols[i] * pow(clamp(1.0 - pd / 0.24, 0.0, 1.0), 2.0) * uPools[i].w;\n' +
          '}\n';
      }
      shader.fragmentShader =
        'uniform vec3 uRimColor;\nuniform float uRimStr;\n' +
        (usePools ? 'varying vec3 vLpW;\nuniform vec4 uPools[' + LP.POOL_N + '];\nuniform vec3 uPoolCols[' + LP.POOL_N + '];\n' : '') +
        shader.fragmentShader.replace(
          '#include <output_fragment>',
          'float lpRim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.4);\n' +
            'outgoingLight += uRimColor * lpRim * uRimStr;\n' + extra +
            '#include <output_fragment>'
        );
    };
    return mat;
  };

  // 统一的网格创建：默认投射并接收阴影
  LP.mesh = function (geo, mat, opts) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = !(opts && opts.noCast);
    m.receiveShadow = true;
    return m;
  };

  // ---------- 星球表面 ----------
  // 低频起伏（地形高度），星球几何与物体落地共用同一函数，保证脚贴地
  LP.heightAt = function (dir) {
    const x = dir.x, y = dir.y, z = dir.z;
    return (
      0.022 * Math.sin(4.1 * x + 1.3) * Math.sin(3.7 * y + 0.4) * Math.sin(4.4 * z + 2.2) +
      0.012 * Math.sin(9.3 * x + 4.0 * z) * Math.cos(8.1 * y - 1.1)
    );
  };

  LP.surfacePoint = function (dir, lift, out) {
    const n = (out || new THREE.Vector3()).copy(dir).normalize();
    return n.multiplyScalar(LP.PLANET_R + LP.heightAt(n) + (lift || 0));
  };

  const _q = new THREE.Quaternion();
  // 把物体立在星球表面：局部 +Y 对齐球面法线（用于贴地圆环等）
  LP.placeOnSurface = function (obj, dir, lift, yaw) {
    const n = new THREE.Vector3().copy(dir).normalize();
    LP.surfacePoint(n, lift, obj.position);
    obj.quaternion.setFromUnitVectors(LP.UP, n);
    if (yaw) obj.quaternion.multiply(_q.setFromAxisAngle(LP.UP, yaw));
    return obj;
  };

  // 贴地但站直：落点贴合星球表面，姿态一律使用世界 Y 轴朝上（玫瑰、狐狸及 P3 小灯/星星碎片统一沿用）
  LP.placeUpright = function (obj, dir, lift, yaw) {
    const n = new THREE.Vector3().copy(dir).normalize();
    LP.surfacePoint(n, lift, obj.position);
    obj.quaternion.setFromAxisAngle(LP.UP, yaw || 0);
    return obj;
  };

  LP.dir = function (x, y, z) {
    return new THREE.Vector3(x, y, z).normalize();
  };

  // ---------- 贴图（内嵌 data URI，file:// 双击可用） ----------
  const texCache = {};
  LP.texture = function (key) {
    if (texCache[key]) return texCache[key];
    const src = window.LP_TEX && window.LP_TEX[key];
    if (!src) {
      console.warn('[LP] 缺少贴图', key);
      return null;
    }
    const tex = new THREE.Texture();
    const img = new Image();
    img.onload = function () {
      tex.image = img;
      tex.needsUpdate = true;
    };
    img.src = src;
    tex.encoding = THREE.sRGBEncoding;
    texCache[key] = tex;
    return tex;
  };

  // 启动自检：确认 9 张贴图都能上传到 WebGL（不触发跨域安全错误）
  LP.selfTestTextures = function (renderer) {
    const keys = ['01', '02', '03', '04', '05', '06', '07', '08', '09'];
    let ok = 0, done = 0;
    return new Promise(function (resolve) {
      keys.forEach(function (k) {
        const img = new Image();
        img.onload = function () {
          try {
            const t = new THREE.Texture(img);
            t.needsUpdate = true;
            renderer.initTexture(t);
            t.dispose();
            ok++;
          } catch (e) {
            console.error('[LP] 贴图上传失败', k, e);
          }
          if (++done === keys.length) resolve(ok);
        };
        img.onerror = function () {
          console.error('[LP] 贴图解码失败', k);
          if (++done === keys.length) resolve(ok);
        };
        img.src = (window.LP_TEX || {})[k] || '';
      });
    });
  };
})();
