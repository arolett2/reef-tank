// The renderer, its canvas, and the size of that canvas in the window.
import * as THREE from 'three/webgpu';
import { density } from '../render/density';
import type { Options } from './options';

/** Starts WebGPU and puts the canvas on the page. */
export async function createRenderer({ toneMapping, exposure }: Options) {
  if (!navigator.gpu) throw new Error('This page needs WebGPU. Open it in a current desktop Chrome.');
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!('isWebGPUBackend' in renderer.backend))
    throw new Error('WebGPU did not start; the fallback renderer is not supported.');
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = toneMapping;
  renderer.toneMappingExposure = exposure;
  document.body.appendChild(renderer.domElement);
  return renderer;
}

/**
 * Keeps the picture as large as the window. Returns a function that leaves room for a panel, in
 * pixels at the right and at the bottom.
 */
export function fitWindow(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera) {
  const taken = { right: 0, bottom: 0 };
  const resize = () => {
    const width = innerWidth - taken.right;
    const height = innerHeight - taken.bottom;
    renderer.setPixelRatio(density());
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();
  return (right: number, bottom: number) => {
    taken.right = right;
    taken.bottom = bottom;
    resize();
  };
}
