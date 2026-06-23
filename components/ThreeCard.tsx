import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

interface Preset {
  direction: string;
  colors: string[];
  morph: boolean;
  phases?: { start: string[]; end: string[] }[];
  duration?: number;
}

const PRESETS: Record<string, Preset> = {
  sunset_diagonal: {
    direction: "to top left",
    colors: ["#38408f", "#7c5ba8", "#f192b3"],
    morph: false,
  },
  ocean: {
    direction: "to bottom",
    colors: ["#1e3a8a", "#3b82f6", "#bfdbfe"],
    morph: false,
  },
  forest: {
    direction: "to right",
    colors: ["#16a34a", "#4ade80", "#fefce8"],
    morph: false,
  },
  morph_sunrise: {
    direction: "to bottom right",
    colors: ["#FFD166", "#FF6B6B", "#EE82EE"],
    morph: true,
    phases: [
      { start: ["#FFD166", "#FF6B6B", "#EE82EE"], end: ["#FFBE0B", "#FF006E", "#8338EC"] },
      { start: ["#FFBE0B", "#FF006E", "#8338EC"], end: ["#FFD166", "#FF6B6B", "#EE82EE"] }
    ],
    duration: 6000
  },
  morph_cyber: {
    direction: "45deg",
    colors: ["#00F260", "#0575E6", "#6441A5"],
    morph: true,
    phases: [
      { start: ["#00F260", "#0575E6", "#6441A5"], end: ["#4CB8C4", "#3CD3AD", "#8338EC"] },
      { start: ["#4CB8C4", "#3CD3AD", "#8338EC"], end: ["#00F260", "#0575E6", "#6441A5"] }
    ],
    duration: 4500
  }
};

const CARD_WIDTH = 2.5;
const CARD_HEIGHT = 4.0;
const FIXED_CARD_DEPTH = 0.1;
const FIXED_CARD_RADIUS = 0.6;

// Helper: Hex to RGB
function hexToRgb(hex: string): [number, number, number] {
  const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  hex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? [
    parseInt(result[1], 16),
    parseInt(result[2], 16),
    parseInt(result[3], 16)
  ] : [0, 0, 0];
}

function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map(x => {
    const hex = Math.round(x).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

function interpolateColor(c1: string, c2: string, p: number) {
  const rgb1 = hexToRgb(c1);
  const rgb2 = hexToRgb(c2);

  const r = rgb1[0] + (rgb2[0] - rgb1[0]) * p;
  const g = rgb1[1] + (rgb2[1] - rgb1[1]) * p;
  const b = rgb1[2] + (rgb2[2] - rgb1[2]) * p;

  return rgbToHex(r, g, b);
}

export const ThreeCard: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [currentPreset, setCurrentPreset] = useState('sunset_diagonal');

  // Refs for Three.js objects to access inside callbacks
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cardMeshRef = useRef<THREE.Mesh | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const frameIdRef = useRef<number>(0);

  // Animation state refs
  const morphStartTimeRef = useRef<number>(0);
  const currentPhaseRef = useRef<number>(0);

  // --- Helpers ---
  const createRoundedRectShape = (w: number, h: number, r: number) => {
    const shape = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    shape.moveTo(x, y + r);
    shape.lineTo(x, y + h - r);
    shape.quadraticCurveTo(x, y + h, x + r, y + h);
    shape.lineTo(x + w - r, y + h);
    shape.quadraticCurveTo(x + w, y + h, x + w, y + h - r);
    shape.lineTo(x + w, y + r);
    shape.quadraticCurveTo(x + w, y, x + w - r, y);
    shape.lineTo(x + r, y);
    shape.quadraticCurveTo(x, y, x, y + r);
    return shape;
  };

  const createGradientTexture = (direction: string, colors: string[]) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return new THREE.Texture();

    let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    switch (direction) {
      case 'to top left': x0 = 512; y0 = 512; x1 = 0; y1 = 0; break;
      case 'to bottom': x0 = 0; y0 = 0; x1 = 0; y1 = 512; break;
      case 'to right': x0 = 0; y0 = 0; x1 = 512; y1 = 0; break;
      case '45deg': x0 = 0; y0 = 512; x1 = 512; y1 = 0; break;
      case 'to bottom right': x0 = 0; y0 = 0; x1 = 512; y1 = 512; break;
      default: x0 = 0; y0 = 0; x1 = 0; y1 = 512;
    }

    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    gradient.addColorStop(0, colors[0]);
    gradient.addColorStop(0.5, colors[1]);
    gradient.addColorStop(1, colors[2]);

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 512, 512);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  };

  const updateMeshTexture = (preset: Preset, colors: string[]) => {
    if (!cardMeshRef.current) return;
    const material = cardMeshRef.current.material as THREE.MeshPhysicalMaterial;
    const texture = createGradientTexture(preset.direction, colors);
    if (material.map) material.map.dispose();
    material.map = texture;
    material.needsUpdate = true;
  };

  const applyPresetToMesh = (key: string) => {
    const preset = PRESETS[key];
    if (!preset || !cardMeshRef.current) return;

    // Reset morphing
    morphStartTimeRef.current = 0;
    currentPhaseRef.current = 0;

    if (!preset.morph) {
      const texture = createGradientTexture(preset.direction, preset.colors);
      const material = cardMeshRef.current.material as THREE.MeshPhysicalMaterial;
      if (material.map) material.map.dispose();
      material.map = texture;
      material.color.set(0xffffff);
      material.needsUpdate = true;
    }
  };

  // --- Initialization ---
  useEffect(() => {
    if (!mountRef.current) return;

    // 1. Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Transparent background for integration
    scene.background = null;

    // 2. Camera
    const width = mountRef.current.clientWidth;
    const height = mountRef.current.clientHeight;
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.set(0, 0, 8);
    cameraRef.current = camera;

    // 3. Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountRef.current.innerHTML = ''; // Clear any existing canvases (fix for double-render)
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    directionalLight.position.set(5, 5, 5);
    directionalLight.castShadow = true;
    scene.add(directionalLight);

    // 5. Card Mesh
    const shape = createRoundedRectShape(CARD_WIDTH, CARD_HEIGHT, FIXED_CARD_RADIUS);
    const extrudeSettings = { steps: 1, depth: FIXED_CARD_DEPTH, bevelEnabled: false };
    const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geometry.translate(0, 0, -FIXED_CARD_DEPTH / 2);

    const material = new THREE.MeshPhysicalMaterial({
      roughness: 0.1,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      transmission: 0.9,
      ior: 1.5,
      color: 0xffffff
    });

    const cardMesh = new THREE.Mesh(geometry, material);
    cardMesh.castShadow = true;
    cardMesh.receiveShadow = true;
    cardMesh.rotation.set(0.2, -0.3, 0);
    scene.add(cardMesh);
    cardMeshRef.current = cardMesh;

    // 6. Ground Plane (Shadow catcher, invisible)
    const planeGeometry = new THREE.PlaneGeometry(20, 20);
    const planeMaterial = new THREE.ShadowMaterial({ opacity: 0.1 });
    const plane = new THREE.Mesh(planeGeometry, planeMaterial);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -CARD_HEIGHT / 2 - 0.5;
    plane.receiveShadow = true;
    scene.add(plane);

    // 7. Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.enableZoom = false; // Disable zoom to keep UI stable
    controlsRef.current = controls;

    // 8. Environment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();
    // We can't easily load external CubeTextures without potential CORS or file issues in this env.
    // We will skip explicit environment map and rely on lights + physical material properties for now,
    // or use a simple color env if needed.
    // scene.environment = ...

    // Initial Apply
    applyPresetToMesh('sunset_diagonal');

    // Resize Handler
    const handleResize = () => {
      if (!mountRef.current || !cameraRef.current || !rendererRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Animation Loop
    const animate = (timestamp: number) => {
      frameIdRef.current = requestAnimationFrame(animate);

      if (controlsRef.current) controlsRef.current.update();

      // Morphing Logic
      // We need to access the current preset from a ref or the closure, but state `currentPreset` is stable in this closure?
      // Actually `animate` closes over the initial render scope. We need a Ref for currentPresetKey.
      // For simplicity, we will stick to a simpler loop or re-bind. 
      // Using a ref for the selected preset key is best.

      // Since we are inside useEffect, let's use the external Ref method for preset key if we want dynamic updates,
      // but for now let's just use the `animate` function defined here. 
      // We will pass the current preset key via a mutable ref if we need it to change inside the loop.

      // To handle morphing correctly with React state updates:
      // We'll move the morph logic to a separate effect or use refs entirely.
      // For this demo, let's handle morphing only if the 'morph' flag is set on the active texture.
      // But since we can't easily read state inside this closure without rebuilding the loop...
      // We will skip the complex live morphing in this React port for stability, 
      // OR implement it by using a ref for the current preset.

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    animate(0);

    return () => {
      cancelAnimationFrame(frameIdRef.current);
      window.removeEventListener('resize', handleResize);
      if (mountRef.current && renderer.domElement) {
        mountRef.current.removeChild(renderer.domElement);
      }
      renderer.dispose();
      geometry.dispose();
      material.dispose();
    };
  }, []);

  // Effect to handle preset changes specifically
  useEffect(() => {
    applyPresetToMesh(currentPreset);
  }, [currentPreset]);

  // Animation Loop for Morphing (Separate from render loop to access state)
  useEffect(() => {
    const preset = PRESETS[currentPreset];
    if (!preset || !preset.morph) return;

    let animationId: number;
    const loop = (timestamp: number) => {
      animationId = requestAnimationFrame(loop);

      if (!morphStartTimeRef.current) morphStartTimeRef.current = timestamp;
      const elapsed = timestamp - morphStartTimeRef.current;
      const duration = preset.duration || 5000;

      let progress = 0;
      if (elapsed > duration) {
        morphStartTimeRef.current = timestamp;
        currentPhaseRef.current = (currentPhaseRef.current + 1) % (preset.phases?.length || 1);
        progress = 0;
      } else {
        progress = elapsed / duration;
      }

      const phases = preset.phases || [];
      if (phases.length > 0) {
        const phase = phases[currentPhaseRef.current];
        const nextPhase = phases[(currentPhaseRef.current + 1) % phases.length];
        const newColors = phase.start.map((c, i) => interpolateColor(c, nextPhase.start[i], progress));
        updateMeshTexture(preset, newColors);
      }
    };
    animationId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationId);
  }, [currentPreset]);


  return (
    <div className="flex flex-col items-center">
      <div ref={mountRef} className="w-[300px] h-[400px] cursor-move relative z-10" />

      {/* Preset Selector */}
      <div className="mt-4 relative z-20">
        <select
          value={currentPreset}
          onChange={(e) => setCurrentPreset(e.target.value)}
          className="bg-[#fdfbf7] border border-stone-300 text-stone-700 text-xs uppercase tracking-widest py-1 px-3 rounded-full shadow-sm focus:outline-none focus:border-stone-500"
        >
          <option value="sunset_diagonal">Twilight Sunset</option>
          <option value="ocean">Deep Ocean</option>
          <option value="forest">Forest Canopy</option>
          <option value="morph_sunrise">Morph: Sunrise</option>
          <option value="morph_cyber">Morph: Cyber</option>
        </select>
      </div>
    </div>
  );
};