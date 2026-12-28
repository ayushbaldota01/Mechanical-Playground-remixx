import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { ChevronDown, ChevronUp, Grid3X3, RotateCcw, Box } from 'lucide-react';
import type { ProjectAttachment } from '../lib/fileReader';

export interface CadModelStats {
  triangles: number;
  vertices: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  volume?: number;
}

interface CadViewer3DProps {
  attachment: ProjectAttachment;
  onStats?: (stats: CadModelStats | null) => void;
}

type FinishId = 'steel' | 'anodized' | 'matte' | 'brass';
type CameraPresetId = 'iso' | 'front' | 'top' | 'right';

const FINISH_PRESETS: Record<FinishId, { label: string; color: number; metalness: number; roughness: number }> = {
  steel: { label: 'Steel', color: 0xbac3ce, metalness: 0.85, roughness: 0.28 },
  anodized: { label: 'Blue', color: 0x2b629c, metalness: 0.65, roughness: 0.34 },
  matte: { label: 'Matte', color: 0x8f99a3, metalness: 0.08, roughness: 0.72 },
  brass: { label: 'Brass', color: 0xc2a263, metalness: 0.88, roughness: 0.24 },
};

const PRESET_DIRS: Record<CameraPresetId, [number, number, number]> = {
  iso: [1.15, 0.85, 1.15],
  front: [0, 0.2, 1.85],
  top: [0, 1.9, 0.08],
  right: [1.85, 0.2, 0],
};

// Reusable module-scope math helpers to avoid per-frame allocations.
const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3(0, 0.5, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(20, 25, 35, 0.34)');
    grad.addColorStop(0.55, 'rgba(20, 25, 35, 0.12)');
    grad.addColorStop(1, 'rgba(20, 25, 35, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function computeGeometryStats(root: THREE.Object3D): CadModelStats {
  let triangles = 0;
  let vertices = 0;
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const geo = (child as THREE.Mesh).geometry;
      if (geo) {
        const pos = geo.getAttribute('position');
        if (pos) vertices += pos.count;
        if (geo.index) triangles += Math.floor(geo.index.count / 3);
        else if (pos) triangles += Math.floor(pos.count / 3);
      }
    } else if ((child as THREE.Points).isPoints) {
      const geo = (child as THREE.Points).geometry;
      const pos = geo?.getAttribute('position');
      if (pos) vertices += pos.count;
    }
  });

  return {
    triangles,
    vertices,
    sizeX: size.x,
    sizeY: size.y,
    sizeZ: size.z,
  };
}

function disposeObjectTree(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

export function CadViewer3D({ attachment, onStats }: CadViewer3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;

  const [finish, setFinish] = useState<FinishId>('steel');
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const sceneApiRef = useRef<{
    applyAppearance: (f: FinishId, wf: boolean) => void;
    setHelpers: (grid: boolean, axes: boolean) => void;
    jumpPreset: (preset: CameraPresetId) => void;
  } | null>(null);

  useEffect(() => {
    sceneApiRef.current?.applyAppearance(finish, wireframe);
  }, [finish, wireframe]);

  useEffect(() => {
    sceneApiRef.current?.setHelpers(showGrid, showAxes);
  }, [showGrid, showAxes]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    setLoadError(null);
    setLoading(true);

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(mount.clientWidth, 320);
    const height = Math.max(mount.clientHeight, 260);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f4f7);
    scene.fog = new THREE.Fog(0xf2f4f7, 9, 26);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.01, 100);
    camera.position.set(2.8, 2.1, 2.8);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    // Procedural studio reflection environment (zero external HDR dependencies)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Balanced warm/cool 3-point rig
    const hemi = new THREE.HemisphereLight(0xdce8f8, 0xb8bec6, 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.0);
    keyLight.position.set(4.5, 7, 3.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.2;
    keyLight.shadow.camera.right = 3.2;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc2d8f0, 0.9);
    rimLight.position.set(-4, 3, -3.5);
    scene.add(rimLight);

    // Drafting-table ground grid + soft contact shadow
    const grid = new THREE.GridHelper(10, 20, 0xc3cbd6, 0xdce1e8);
    (grid.material as THREE.Material).polygonOffset = true;
    (grid.material as THREE.Material).polygonOffsetFactor = -1;
    (grid.material as THREE.Material).polygonOffsetUnits = -1;
    scene.add(grid);

    const axes = new THREE.AxesHelper(1.2);
    axes.position.y = 0.004;
    scene.add(axes);

    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(3.4, 3.4);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    scene.add(shadowPlane);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 18;
    controls.minDistance = 0.25;
    controls.target.set(0, 0.5, 0);

    let disposed = false;
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let cameraGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    let lastTime = performance.now();
    let baseRadius = 2.6;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let animating = false;
        if (cameraGoal) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoal.pos.x, 9, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraGoal.pos.y, 9, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraGoal.pos.z, 9, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, cameraGoal.target.x, 9, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, cameraGoal.target.y, 9, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, cameraGoal.target.z, 9, dt);
          if (camera.position.distanceTo(cameraGoal.pos) < 0.015) {
            camera.position.copy(cameraGoal.pos);
            controls.target.copy(cameraGoal.target);
            cameraGoal = null;
          } else {
            animating = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || animating) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      cameraGoal = null;
    });

    const customMaterials: THREE.MeshStandardMaterial[] = [];

    const applyAppearance = (f: FinishId, wf: boolean) => {
      const preset = FINISH_PRESETS[f];
      customMaterials.forEach((m) => {
        m.color.setHex(preset.color);
        m.metalness = preset.metalness;
        m.roughness = preset.roughness;
        m.wireframe = wf;
        m.needsUpdate = true;
      });
      modelGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mat = (child as THREE.Mesh).material;
          if (mat instanceof THREE.MeshStandardMaterial && !customMaterials.includes(mat)) {
            mat.wireframe = wf;
            mat.needsUpdate = true;
          }
        }
      });
      requestRender();
    };

    const setHelpers = (g: boolean, a: boolean) => {
      grid.visible = g;
      axes.visible = a;
      requestRender();
    };

    const jumpPreset = (preset: CameraPresetId) => {
      const dir = PRESET_DIRS[preset];
      _targetPos.set(dir[0], dir[1], dir[2]).normalize().multiplyScalar(baseRadius);
      _targetPos.add(_targetLook);
      if (isSoftwareGl) {
        camera.position.copy(_targetPos);
        controls.target.copy(_targetLook);
        cameraGoal = null;
        requestRender();
      } else {
        cameraGoal = { pos: _targetPos.clone(), target: _targetLook.clone() };
        requestRender();
      }
    };

    sceneApiRef.current = { applyAppearance, setHelpers, jumpPreset };

    const finalizeObject = (obj: THREE.Object3D, stats: CadModelStats) => {
      if (disposed) {
        disposeObjectTree(obj);
        return;
      }
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
      const scale = 2.0 / maxDim;

      obj.scale.setScalar(scale);
      obj.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      modelGroup.add(obj);

      const scaledH = size.y * scale;
      _targetLook.set(0, scaledH * 0.5, 0);
      controls.target.copy(_targetLook);
      baseRadius = Math.max(2.3, Math.hypot(size.x * scale, scaledH, size.z * scale) * 1.15);
      camera.position.set(baseRadius * 0.72, scaledH * 0.55 + baseRadius * 0.52, baseRadius * 0.72);
      controls.update();

      shadowPlane.scale.setScalar(Math.max(0.7, Math.max(size.x, size.z) * scale * 0.9));
      onStatsRef.current?.(stats);
      setLoading(false);
      if (!isSoftwareGl) renderer.compile(scene, camera);
      requestRender();
    };

    const makeCadMaterial = () => {
      const preset = FINISH_PRESETS[finish];
      const mat = new THREE.MeshStandardMaterial({
        color: preset.color,
        metalness: preset.metalness,
        roughness: preset.roughness,
        wireframe,
        side: THREE.DoubleSide,
      });
      customMaterials.push(mat);
      return mat;
    };

    // Load according to file type
    try {
      if (attachment.kind === 'cad_step') {
        if (!attachment.stepPoints || attachment.stepPoints.length < 3) {
          setLoadError('No 3D vertices found in this STEP file. Inspect the parsed CAD metadata on the right.');
          setLoading(false);
          onStatsRef.current?.(null);
        } else {
          const group = new THREE.Group();
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(attachment.stepPoints, 3));
          geo.computeBoundingBox();

          const mat = new THREE.PointsMaterial({
            color: 0x1d4e89,
            size: 0.045,
            sizeAttenuation: true,
          });
          const cloud = new THREE.Points(geo, mat);
          group.add(cloud);

          if (geo.boundingBox) {
            const boxHelper = new THREE.Box3Helper(geo.boundingBox, 0x0f766e);
            group.add(boxHelper);
          }

          const stats = computeGeometryStats(group);
          finalizeObject(group, stats);
        }
      } else if (attachment.kind === 'cad_mesh' && attachment.arrayBuffer) {
        const ext = attachment.ext;
        if (ext === 'stl') {
          const loader = new STLLoader();
          const geo = loader.parse(attachment.arrayBuffer);
          geo.computeVertexNormals();
          const mesh = new THREE.Mesh(geo, makeCadMaterial());
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = !isSoftwareGl;
          const group = new THREE.Group();
          group.add(mesh);
          finalizeObject(group, computeGeometryStats(group));
        } else if (ext === 'ply') {
          const loader = new PLYLoader();
          const geo = loader.parse(attachment.arrayBuffer);
          geo.computeVertexNormals();
          const hasVertexColors = Boolean(geo.getAttribute('color'));
          const mat = hasVertexColors
            ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, wireframe })
            : makeCadMaterial();
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = !isSoftwareGl;
          mesh.receiveShadow = !isSoftwareGl;
          const group = new THREE.Group();
          group.add(mesh);
          finalizeObject(group, computeGeometryStats(group));
        } else if (ext === 'obj') {
          const text = new TextDecoder().decode(attachment.arrayBuffer);
          const loader = new OBJLoader();
          const obj = loader.parse(text);
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              if (mesh.geometry && !mesh.geometry.getAttribute('normal')) {
                mesh.geometry.computeVertexNormals();
              }
              mesh.material = makeCadMaterial();
              mesh.castShadow = !isSoftwareGl;
              mesh.receiveShadow = !isSoftwareGl;
            }
          });
          finalizeObject(obj, computeGeometryStats(obj));
        } else if (ext === 'glb' || ext === 'gltf') {
          const loader = new GLTFLoader();
          loader.parse(
            attachment.arrayBuffer,
            '',
            (gltf) => {
              gltf.scene.traverse((child) => {
                if ((child as THREE.Mesh).isMesh) {
                  child.castShadow = !isSoftwareGl;
                  child.receiveShadow = !isSoftwareGl;
                }
              });
              finalizeObject(gltf.scene, computeGeometryStats(gltf.scene));
            },
            (err) => {
              if (!disposed) {
                setLoadError(
                  err instanceof Error ? `Could not parse ${ext.toUpperCase()}: ${err.message}` : `Failed to read ${ext.toUpperCase()} file.`
                );
                setLoading(false);
              }
            }
          );
        } else {
          setLoadError(`Unsupported 3D format: .${ext}`);
          setLoading(false);
        }
      } else {
        setLoadError('No readable 3D geometry found for this file.');
        setLoading(false);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? `CAD reader error: ${err.message}` : 'Failed to read CAD geometry.'
      );
      setLoading(false);
    }

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 200);
      const h = Math.max(entry.contentRect.height, 180);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(mount);

    requestRender();

    return () => {
      disposed = true;
      sceneApiRef.current = null;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.dispose();
      disposeObjectTree(modelGroup);
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
      axes.geometry.dispose();
      (axes.material as THREE.Material).dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
    // Rebuild WebGL scene only when the active file changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachment.id]);

  return (
    <div className="relative flex-1 min-h-[300px] w-full bg-[#f2f4f7] overflow-hidden rounded-lg border border-rule">
      {/* Dedicated WebGL container isolated from React HUD */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal top-left file label */}
      <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-sheet/95 border border-rule text-[11px] font-medium text-ink pointer-events-none flex items-center gap-1.5">
        <Box className="w-3.5 h-3.5 text-blueprint" />
        <span className="truncate max-w-[220px]">{attachment.name}</span>
        {attachment.kind === 'cad_step' && (
          <span className="text-[10px] text-ink-muted font-mono">3D Points</span>
        )}
      </div>

      {loading && !loadError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#f2f4f7]/90 text-xs text-ink-secondary pointer-events-none">
          Reading CAD geometry...
        </div>
      )}

      {loadError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 bg-[#f2f4f7]">
          <div className="max-w-md rounded-lg border border-rule bg-sheet p-4 text-xs text-ink-secondary text-center">
            {loadError}
          </div>
        </div>
      )}

      {/* Collapsible bottom control dock (zero side occlusion, no backdrop-filter) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[94%] flex flex-col items-center gap-1">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border border-rule bg-sheet text-[10.5px] font-medium text-ink-secondary hover:text-ink"
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          <span>{dockOpen ? 'Hide Controls' : 'Controls'}</span>
        </button>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rule-strong bg-sheet text-[11px]">
            {(['iso', 'front', 'top', 'right'] as CameraPresetId[]).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => sceneApiRef.current?.jumpPreset(preset)}
                className="px-2 py-0.5 rounded border border-rule bg-canvas/60 hover:border-blueprint hover:text-blueprint text-ink capitalize"
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              onClick={() => sceneApiRef.current?.jumpPreset('iso')}
              aria-label="Reset camera"
              title="Reset view"
              className="p-1 rounded border border-rule bg-canvas/60 hover:border-blueprint hover:text-blueprint text-ink-secondary"
            >
              <RotateCcw className="w-3 h-3" />
            </button>

            <span className="h-3.5 w-px bg-rule mx-0.5" />

            {attachment.kind === 'cad_mesh' && (
              <>
                {(Object.keys(FINISH_PRESETS) as FinishId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFinish(id)}
                    className={`px-2 py-0.5 rounded border transition-colors ${
                      finish === id
                        ? 'border-blueprint bg-blueprint-tint text-blueprint font-medium'
                        : 'border-rule bg-sheet text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {FINISH_PRESETS[id].label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setWireframe((v) => !v)}
                  className={`px-2 py-0.5 rounded border transition-colors ${
                    wireframe
                      ? 'border-blueprint bg-blueprint-tint text-blueprint font-medium'
                      : 'border-rule bg-sheet text-ink-secondary hover:text-ink'
                  }`}
                >
                  Wire
                </button>
                <span className="h-3.5 w-px bg-rule mx-0.5" />
              </>
            )}

            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                showGrid
                  ? 'border-blueprint/50 bg-blueprint-tint/60 text-blueprint font-medium'
                  : 'border-rule bg-sheet text-ink-secondary'
              }`}
            >
              <Grid3X3 className="w-3 h-3" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAxes((v) => !v)}
              className={`px-2 py-0.5 rounded border ${
                showAxes
                  ? 'border-blueprint/50 bg-blueprint-tint/60 text-blueprint font-medium'
                  : 'border-rule bg-sheet text-ink-secondary'
              }`}
            >
              Axes
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
