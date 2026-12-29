// Feasibility test: an animated full-body character sprinting on a lit platform with soft shadows.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let renderer, scene, camera, mixer, hero, done = false;
const DT = 1 / 30;

export async function setup({ W, H }) {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87c8ff);
  scene.fog = new THREE.Fog(0x87c8ff, 20, 60);
  camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(6, 12, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 });
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 80), new THREE.MeshStandardMaterial({ color: 0x7ed957 }));
  ground.position.set(0, -0.5, -30);
  ground.receiveShadow = true;
  scene.add(ground);
  for (let i = 0; i < 20; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 20, 0.7, 0.55) }));
    b.position.set((i % 2 ? 2.5 : -2.5), 0.5, -i * 4);
    b.castShadow = true;
    scene.add(b);
  }
  const g = await new GLTFLoader().loadAsync("/assets/chars/character-female-b.glb");
  hero = g.scene;
  hero.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  hero.rotation.y = Math.PI;
  scene.add(hero);
  mixer = new THREE.AnimationMixer(hero);
  mixer.clipAction(THREE.AnimationClip.findByName(g.animations, "sprint")).play();
}

export function frame(i) {
  mixer.update(DT);
  hero.position.z -= 6 * DT;
  camera.position.set(3, 3.2, hero.position.z + 5.5);
  camera.lookAt(hero.position.x, 1, hero.position.z - 1.5);
  renderer.render(scene, camera);
  return { jpg: renderer.domElement.toDataURL("image/jpeg", 0.9), done };
}

export function info() { return { ok: true }; }
