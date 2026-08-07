'use client';

import React, { useRef, useEffect, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { Download, Loader2, Box } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface VoxelData {
  voxels: Array<{
    x: number;
    y: number;
    z: number;
    color?: string;
    colors?: {
      front: string;
      side: string;
      top: string;
    };
  }>;
  gridSize: number;
}

export default function VoxelCanvas({ data }: { data: VoxelData | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const voxelGroupRef = useRef<THREE.Group | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x121214); // Dark Studio

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    camera.position.set(2.8, 2.5, 3.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.95);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
    dirLight.position.set(8, 12, 8);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const gridHelper = new THREE.GridHelper(3.5, 28, 0x3f3f46, 0x27272a);
    gridHelper.position.y = -0.01;
    scene.add(gridHelper);

    if (data && data.voxels && data.voxels.length > 0) {
      const voxelGroup = new THREE.Group();
      voxelGroup.name = 'VoxelModel';
      const gridSize = data.gridSize || 32;
      const voxelSize = 2.0 / gridSize;
      const offset = gridSize / 2;

      // Interior Culling
      const voxelSet = new Set<string>();
      data.voxels.forEach((v) => voxelSet.add(`${v.x},${v.y},${v.z}`));

      const visibleVoxels = data.voxels.filter((v) => {
        const isExposed =
          !voxelSet.has(`${v.x + 1},${v.y},${v.z}`) ||
          !voxelSet.has(`${v.x - 1},${v.y},${v.z}`) ||
          !voxelSet.has(`${v.x},${v.y + 1},${v.z}`) ||
          !voxelSet.has(`${v.x},${v.y - 1},${v.z}`) ||
          !voxelSet.has(`${v.x},${v.y},${v.z + 1}`) ||
          !voxelSet.has(`${v.x},${v.y},${v.z - 1}`);
        return isExposed;
      });

      const boxGeo = new THREE.BoxGeometry(voxelSize * 0.96, voxelSize * 0.96, voxelSize * 0.96);
      const materialCache = new Map<string, THREE.Material[]>();

      visibleVoxels.forEach((v) => {
        const fColor = v.colors?.front || v.color || '#ef4444';
        const sColor = v.colors?.side || v.color || '#ef4444';
        const tColor = v.colors?.top || v.color || '#ef4444';

        const matKey = `${fColor}_${sColor}_${tColor}`;

        if (!materialCache.has(matKey)) {
          const matFront = new THREE.MeshLambertMaterial({ color: new THREE.Color(fColor), flatShading: true });
          const matSide = new THREE.MeshLambertMaterial({ color: new THREE.Color(sColor), flatShading: true });
          const matTop = new THREE.MeshLambertMaterial({ color: new THREE.Color(tColor), flatShading: true });

          const materials = [
            matSide, // Right
            matSide, // Left
            matTop,  // Top
            matTop,  // Bottom
            matFront,// Front
            matFront // Back
          ];
          materialCache.set(matKey, materials);
        }

        const mesh = new THREE.Mesh(boxGeo, materialCache.get(matKey));
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const posX = (v.x - offset) * voxelSize;
        const posY = (v.y - offset) * voxelSize + 0.5;
        const posZ = (v.z - offset) * voxelSize;

        mesh.position.set(posX, posY, posZ);
        voxelGroup.add(mesh);
      });

      scene.add(voxelGroup);
      voxelGroupRef.current = voxelGroup;

      const box = new THREE.Box3().setFromObject(voxelGroup);
      const center = box.getCenter(new THREE.Vector3());
      controls.target.copy(center);
      camera.position.set(center.x + 2.2, center.y + 1.8, center.z + 2.8);
    } else {
      voxelGroupRef.current = null;
      const geometry = new THREE.BoxGeometry(1, 1, 1);
      const material = new THREE.MeshLambertMaterial({
        color: 0x334155,
        wireframe: true,
      });
      const placeholder = new THREE.Mesh(geometry, material);
      placeholder.position.y = 0.5;
      scene.add(placeholder);
    }

    let animationFrameId: number;
    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!containerRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(animationFrameId);
      renderer.dispose();
    };
  }, [data]);

  const handleExportGLTF = async () => {
    if (!voxelGroupRef.current) return;
    setIsExporting(true);
    try {
      const exporter = new GLTFExporter();
      exporter.parse(
        voxelGroupRef.current,
        (result) => {
          if (result instanceof ArrayBuffer) {
            const blob = new Blob([result], { type: 'model/gltf-binary' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'voxel_model.glb';
            link.click();
            URL.revokeObjectURL(url);
          } else {
            const output = JSON.stringify(result, null, 2);
            const blob = new Blob([output], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'voxel_model.gltf';
            link.click();
            URL.revokeObjectURL(url);
          }
          setIsExporting(false);
        },
        (error) => {
          console.error('Export error:', error);
          setIsExporting(false);
        },
        { binary: true }
      );
    } catch (err) {
      console.error('Export failed:', err);
      setIsExporting(false);
    }
  };

  // Export as Blockbench Project File (.bbmodel) WITH Embedded Texture Atlas
  const handleExportBlockbench = () => {
    if (!data || !data.voxels) return;

    // Collect all unique colors into a texture palette grid
    const colorMap = new Map<string, number>();
    const uniqueColors: string[] = [];

    data.voxels.forEach((v) => {
      const c = v.colors?.front || v.color || '#ef4444';
      if (!colorMap.has(c)) {
        colorMap.set(c, uniqueColors.length);
        uniqueColors.push(c);
      }
    });

    // Generate 16x16 Texture Palette PNG Data URI for Blockbench
    const texCanvas = document.createElement('canvas');
    const atlasSize = Math.ceil(Math.sqrt(uniqueColors.length)) || 1;
    texCanvas.width = atlasSize;
    texCanvas.height = atlasSize;
    const ctx = texCanvas.getContext('2d');

    if (ctx) {
      uniqueColors.forEach((colorHex, idx) => {
        const px = idx % atlasSize;
        const py = Math.floor(idx / atlasSize);
        ctx.fillStyle = colorHex;
        ctx.fillRect(px, py, 1, 1);
      });
    }

    const textureDataUrl = texCanvas.toDataURL('image/png');

    const elements = data.voxels.map((v, i) => {
      const hex = v.colors?.front || v.color || '#ef4444';
      const colorIdx = colorMap.get(hex) || 0;
      const u = (colorIdx % atlasSize);
      const vIdx = Math.floor(colorIdx / atlasSize);

      const u1 = (u / atlasSize) * 16;
      const v1 = (vIdx / atlasSize) * 16;
      const u2 = ((u + 1) / atlasSize) * 16;
      const v2 = ((vIdx + 1) / atlasSize) * 16;

      return {
        name: `voxel_${v.x}_${v.y}_${v.z}`,
        from: [v.x, v.y, v.z],
        to: [v.x + 1, v.y + 1, v.z + 1],
        color: 0,
        faces: {
          north: { uv: [u1, v1, u2, v2], texture: 0 },
          east: { uv: [u1, v1, u2, v2], texture: 0 },
          south: { uv: [u1, v1, u2, v2], texture: 0 },
          west: { uv: [u1, v1, u2, v2], texture: 0 },
          up: { uv: [u1, v1, u2, v2], texture: 0 },
          down: { uv: [u1, v1, u2, v2], texture: 0 },
        },
      };
    });

    const bbmodelData = {
      meta: {
        format_version: '4.0',
        creation_time: Math.floor(Date.now() / 1000),
        model_format: 'free',
        box_uv: false,
      },
      name: 'voxel_model',
      geometry_name: 'voxel_model',
      textures: [
        {
          uuid: 'voxel_texture_0',
          name: 'palette_texture',
          folder: 'block',
          namespace: '',
          id: '0',
          source: textureDataUrl,
        },
      ],
      elements,
      outliner: elements.map((e) => e.name),
    };

    const output = JSON.stringify(bbmodelData, null, 2);
    const blob = new Blob([output], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'voxel_model.bbmodel';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="relative w-full h-[550px] bg-zinc-950 rounded-xl overflow-hidden border border-zinc-800 shadow-2xl">
      <div ref={containerRef} className="w-full h-full" />
      <div className="absolute bottom-4 right-4 flex gap-2">
        <Button
          onClick={handleExportGLTF}
          disabled={!data || isExporting}
          className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 shadow-md flex items-center gap-2"
        >
          {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download .GLB
        </Button>
        <Button
          onClick={handleExportBlockbench}
          disabled={!data}
          className="bg-blue-600 hover:bg-blue-500 text-white shadow-md flex items-center gap-2"
        >
          <Box className="w-4 h-4" />
          Download .bbmodel (Blockbench)
        </Button>
      </div>
    </div>
  );
}
