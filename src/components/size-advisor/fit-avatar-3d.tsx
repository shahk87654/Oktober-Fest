"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { FitPreference, Gender } from "@/lib/size-types";

type FitAvatar3DProps = {
  gender: Gender;
  activeMeasurement?: string;
  measurements?: Record<string, number>;
  bodyShape?: string;
  fitPreference?: FitPreference;
  unit?: "metric" | "imperial";
};

const forest = 0x183c30;
const ivory = 0xf7f2e8;
const amber = 0xc99a48;
const burgundy = 0x792d38;

function makeMaterial(color: number, roughness = 0.6) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.02,
    clearcoat: roughness > 0.65 ? 0.05 : 0.12,
    clearcoatRoughness: 0.7,
  });
}

function addCapsule(
  parent: THREE.Group,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  material: THREE.Material,
) {
  const length = start.distanceTo(end);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 8, 24), material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
  parent.add(mesh);
}

function addEllipsoid(
  parent: THREE.Group,
  position: [number, number, number],
  scale: [number, number, number],
  material: THREE.Material,
) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
  mesh.geometry.computeVertexNormals();
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  parent.add(mesh);
}

function addEllipticalSurface(
  parent: THREE.Group,
  rings: Array<{ y: number; rx: number; rz: number }>,
  material: THREE.Material,
) {
  const radialSegments = 64;
  const verticalSegments = 10;
  const positions: number[] = [];
  const indices: number[] = [];
  const smoothRings: Array<{ y: number; rx: number; rz: number }> = [];
  const interpolate = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  };

  for (let index = 0; index < rings.length - 1; index += 1) {
    const before = rings[Math.max(0, index - 1)];
    const start = rings[index];
    const end = rings[index + 1];
    const after = rings[Math.min(rings.length - 1, index + 2)];
    for (let segment = 0; segment < verticalSegments; segment += 1) {
      const t = segment / verticalSegments;
      smoothRings.push({
        y: interpolate(before.y, start.y, end.y, after.y, t),
        rx: Math.max(0.01, interpolate(before.rx, start.rx, end.rx, after.rx, t)),
        rz: Math.max(0.01, interpolate(before.rz, start.rz, end.rz, after.rz, t)),
      });
    }
  }
  smoothRings.push(rings[rings.length - 1]);

  smoothRings.forEach((ring) => {
    for (let segment = 0; segment < radialSegments; segment += 1) {
      const angle = (segment / radialSegments) * Math.PI * 2;
      positions.push(Math.cos(angle) * ring.rx, ring.y, Math.sin(angle) * ring.rz);
    }
  });

  for (let ring = 0; ring < smoothRings.length - 1; ring += 1) {
    for (let segment = 0; segment < radialSegments; segment += 1) {
      const a = ring * radialSegments + segment;
      const next = ring * radialSegments + ((segment + 1) % radialSegments);
      const b = (ring + 1) * radialSegments + segment;
      const nextBelow = (ring + 1) * radialSegments + ((segment + 1) % radialSegments);
      indices.push(a, next, b, next, nextBelow, b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  parent.add(mesh);
  return mesh;
}

function measurementRing(
  parent: THREE.Group,
  name: string,
  y: number,
  radius: number,
  activeMeasurement: string | undefined,
) {
  const active = activeMeasurement === name;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, active ? 0.018 : 0.006, 12, 96),
    new THREE.MeshBasicMaterial({
      color: active ? amber : ivory,
      transparent: true,
      opacity: active ? 0.95 : 0.26,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = y;
  parent.add(ring);
}

function measurementLine(parent: THREE.Group, points: THREE.Vector3[], active: boolean) {
  const curve = new THREE.CatmullRomCurve3(points);
  const line = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 28, active ? 0.018 : 0.007, 6, false),
    new THREE.MeshBasicMaterial({
      color: active ? amber : ivory,
      transparent: true,
      opacity: active ? 0.96 : 0.24,
    }),
  );
  parent.add(line);
}

function disposeObject(object: THREE.Object3D) {
  if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.LineSegments)) return;
  object.geometry.dispose();
  const materials = Array.isArray(object.material) ? object.material : [object.material];
  materials.forEach((material) => material.dispose());
}

const measurementNames: Record<string, string> = {
  height: "Height",
  weight: "Weight",
  bust: "Bust",
  underbust: "Underbust",
  chest: "Chest",
  waist: "Waist",
  high_hip: "High hip",
  hip: "Hip",
  shoulder: "Shoulder width",
  back_length: "Back length",
  arm_length: "Arm length",
  sleeve_length: "Sleeve length",
  inseam: "Inseam",
  outseam: "Outseam",
  neck: "Neck",
};

function createFigure(
  gender: Gender,
  activeMeasurement?: string,
  measurements?: Record<string, number>,
  bodyShape?: string,
  fitPreference: FitPreference = "regular",
) {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const isWomen = gender === "women";
  const figureMaterial = makeMaterial(ivory, 0.48);
  const clothMaterial = makeMaterial(isWomen ? burgundy : forest, 0.7);
  const accentMaterial = makeMaterial(amber, 0.42);
  const bustValue = measurements?.bust ?? measurements?.chest ?? (isWomen ? 92 : 102);
  const waistValue = measurements?.waist ?? (isWomen ? 76 : 88);
  const hipValue = measurements?.hip ?? (isWomen ? 98 : 100);
  const shoulderValue = measurements?.shoulder ?? (isWomen ? 40 : 46);
  const weightValue = measurements?.weight;
  const heightValue = measurements?.height ?? 170;
  const bmi = weightValue ? weightValue / ((heightValue / 100) * (heightValue / 100)) : 22;
  const weightScale = THREE.MathUtils.clamp(bmi / 22, 0.78, 1.35);
  const measuredChest = measurements?.bust !== undefined || measurements?.chest !== undefined;
  const measuredWaist = measurements?.waist !== undefined;
  const measuredHip = measurements?.hip !== undefined;
  const measuredShoulder = measurements?.shoulder !== undefined;
  const shapeShoulder = isWomen && !measuredShoulder
    ? bodyShape === "inverted-triangle" ? 1.12 : bodyShape === "pear" ? 0.94 : 1
    : !isWomen && !measuredShoulder
      ? bodyShape === "broad" || bodyShape === "athletic" ? 1.12 : bodyShape === "round" ? 0.96 : 1
      : 1;
  const shapeWaist = isWomen && !measuredWaist
    ? bodyShape === "hourglass" ? 0.88 : bodyShape === "apple" ? 1.12 : bodyShape === "pear" ? 0.96 : 1
    : !isWomen && !measuredWaist
      ? bodyShape === "round" ? 1.14 : bodyShape === "athletic" ? 0.94 : 1
      : 1;
  const shapeHip = isWomen && !measuredHip
    ? bodyShape === "pear" ? 1.12 : bodyShape === "hourglass" ? 1.08 : bodyShape === "inverted-triangle" ? 0.94 : 1
    : !isWomen && !measuredHip
      ? bodyShape === "round" ? 1.08 : bodyShape === "athletic" ? 0.96 : 1
      : 1;
  const chestScale = THREE.MathUtils.clamp(
    (bustValue / (isWomen ? 92 : 102)) * (measuredChest ? 1 : weightScale),
    0.76,
    1.58,
  );
  const waistScale = THREE.MathUtils.clamp(
    (waistValue / (isWomen ? 76 : 88)) * shapeWaist * (measuredWaist ? 1 : weightScale),
    0.72,
    1.68,
  );
  const hipScale = THREE.MathUtils.clamp(
    (hipValue / (isWomen ? 98 : 100)) * shapeHip * (measuredHip ? 1 : weightScale),
    0.76,
    1.58,
  );
  const shoulderScale = THREE.MathUtils.clamp((shoulderValue / (isWomen ? 40 : 46)) * shapeShoulder, 0.86, 1.18);
  const ease = fitPreference === "relaxed" ? 1.08 : fitPreference === "fitted" ? 0.97 : 1;
  const shoulderWidth = (isWomen ? 0.34 : 0.4) * shoulderScale;
  const chestWidth = (isWomen ? 0.29 : 0.32) * chestScale * ease;
  const hipWidth = (isWomen ? 0.35 : 0.31) * hipScale * ease;
  const chestDepth = (isWomen ? 0.19 : 0.21) * chestScale * ease;
  const waistDepth = 0.16 * waistScale * ease;
  const hipDepth = (isWomen ? 0.24 : 0.22) * hipScale * ease;
  const heightScale = THREE.MathUtils.clamp((measurements?.height ?? 170) / 170, 0.8, 1.2);
  body.scale.y = heightScale;
  body.position.y = 0.61 * (heightScale - 1);
  group.scale.setScalar(1.08);

  addEllipsoid(body, [0, 2.44, 0], [0.17, 0.22, 0.16], figureMaterial);
  addEllipsoid(body, [0, 2.49, -0.025], [0.178, 0.205, 0.168], makeMaterial(0x241713, 0.72));
  addEllipsoid(body, [0.11, 2.48, -0.012], [0.075, 0.14, 0.11], makeMaterial(0x241713, 0.72));
  addEllipsoid(body, [-0.11, 2.48, -0.012], [0.075, 0.14, 0.11], makeMaterial(0x241713, 0.72));
  addCapsule(body, new THREE.Vector3(0, 2.1, 0), new THREE.Vector3(0, 2.27, 0), isWomen ? 0.078 : 0.092, figureMaterial);
  addEllipsoid(body, [0.042, 2.44, 0.155], [0.018, 0.012, 0.006], accentMaterial);
  addEllipsoid(body, [-0.042, 2.44, 0.155], [0.018, 0.012, 0.006], accentMaterial);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.055, 12), figureMaterial);
  nose.position.set(0, 2.42, 0.17);
  nose.rotation.x = Math.PI / 2;
  body.add(nose);
  for (const side of [-1, 1]) {
    addEllipsoid(body, [side * 0.172, 2.43, 0], [0.025, 0.055, 0.018], figureMaterial);
  }

  addEllipticalSurface(body, [
    { y: 2.08, rx: shoulderWidth * 0.96, rz: 0.17 },
    { y: 1.88, rx: shoulderWidth, rz: chestDepth },
    { y: 1.76, rx: chestWidth * 1.02, rz: chestDepth * 1.05 },
    { y: 1.62, rx: chestWidth, rz: chestDepth },
    { y: 1.42, rx: chestWidth * 0.92, rz: chestDepth * 0.95 },
    { y: 1.28, rx: 0.235 * waistScale * ease, rz: waistDepth },
    { y: 1.08, rx: hipWidth * 0.94, rz: hipDepth * 0.84 },
    { y: 0.86, rx: isWomen ? 0.39 * hipScale * ease : 0.31 * hipScale * ease, rz: hipDepth },
    { y: 0.62, rx: isWomen ? 0.43 * hipScale * ease : 0.34 * hipScale * ease, rz: hipDepth * 1.04 },
  ], clothMaterial);

  const armRadius = isWomen ? 0.075 : 0.095;
  for (const side of [-1, 1]) {
    addCapsule(
      body,
      new THREE.Vector3(side * shoulderWidth * 0.8, 1.98, 0),
      new THREE.Vector3(side * 0.46, 1.48, 0.02),
      armRadius * 1.08,
      clothMaterial,
    );
    addCapsule(
      body,
      new THREE.Vector3(side * 0.46, 1.48, 0.02),
      new THREE.Vector3(side * 0.48, 1.02, 0.03),
      armRadius * 0.72,
      figureMaterial,
    );
    addEllipsoid(body, [side * 0.48, 0.94, 0.03], [0.045, 0.08, 0.042], figureMaterial);

    addCapsule(
      body,
      new THREE.Vector3(side * 0.15, 0.7, 0),
      new THREE.Vector3(side * 0.18, 0.18, 0.01),
      0.13 * hipScale,
      clothMaterial,
    );
    addCapsule(
      body,
      new THREE.Vector3(side * 0.18, 0.2, 0.01),
      new THREE.Vector3(side * 0.19, -0.56, 0.02),
      0.09,
      figureMaterial,
    );
    addEllipsoid(body, [side * 0.19, -0.64, 0.13], [0.11, 0.07, 0.24], makeMaterial(isWomen ? 0x241713 : 0x1b1b1a, 0.45));
  }

  if (isWomen) {
    const bodicePanel = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.58, 8, 12), accentMaterial);
    bodicePanel.position.set(0, 1.61, 0.192);
    body.add(bodicePanel);
    const hem = new THREE.Mesh(
      new THREE.TorusGeometry(isWomen ? 0.43 * hipScale * ease : 0.34 * hipScale * ease, 0.012, 6, 48),
      accentMaterial,
    );
    hem.rotation.x = Math.PI / 2;
    hem.position.set(0, 0.62, 0);
    body.add(hem);
  }

  measurementRing(body, "bust", 1.75, 0.39 * chestScale, activeMeasurement);
  measurementRing(body, "chest", 1.75, 0.42 * chestScale, activeMeasurement);
  measurementRing(body, "underbust", 1.56, 0.32 * chestScale, activeMeasurement);
  measurementRing(body, "waist", 1.28, 0.27 * waistScale, activeMeasurement);
  measurementRing(body, "high_hip", 1.07, 0.34 * hipScale, activeMeasurement);
  measurementRing(body, "hip", 0.9, 0.39 * hipScale, activeMeasurement);
  measurementRing(body, "shoulder", 2, shoulderWidth + 0.05, activeMeasurement);
  measurementRing(body, "neck", 2.15, 0.13, activeMeasurement);
  measurementLine(body, [
    new THREE.Vector3(0.57, 2.45, 0.03),
    new THREE.Vector3(0.57, 1.65, 0.03),
    new THREE.Vector3(0.57, 0.82, 0.03),
    new THREE.Vector3(0.57, -0.58, 0.03),
  ], activeMeasurement === "height");
  measurementLine(body, [
    new THREE.Vector3(0, 2.13, -0.22),
    new THREE.Vector3(0, 1.75, -0.23),
    new THREE.Vector3(0, 1.28, -0.2),
  ], activeMeasurement === "back_length");
  measurementLine(body, [
    new THREE.Vector3(shoulderWidth, 1.98, 0),
    new THREE.Vector3(0.46, 1.4, 0.02),
    new THREE.Vector3(0.48, 0.98, 0.03),
  ], activeMeasurement === "sleeve_length" || activeMeasurement === "arm_length");
  measurementLine(body, [
    new THREE.Vector3(-0.15, 0.68, 0),
    new THREE.Vector3(-0.18, 0.18, 0.01),
    new THREE.Vector3(-0.19, -0.56, 0.02),
  ], activeMeasurement === "inseam");
  measurementLine(body, [
    new THREE.Vector3(-0.34, 0.72, 0),
    new THREE.Vector3(-0.35, 0.18, 0.01),
    new THREE.Vector3(-0.29, -0.56, 0.02),
  ], activeMeasurement === "outseam");
  measurementLine(body, [
    new THREE.Vector3(-shoulderWidth, 2, 0),
    new THREE.Vector3(shoulderWidth, 2, 0),
  ], activeMeasurement === "shoulder");

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.86, 0.008, 6, 90),
    new THREE.MeshBasicMaterial({ color: amber, transparent: true, opacity: 0.56 }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = -0.68;
  group.add(halo);
  return group;
}

function cameraFrame(height: number | undefined, fieldOfView: number) {
  const heightScale = THREE.MathUtils.clamp((height ?? 170) / 170, 0.8, 1.2);
  const modelHeight = 3.65 * heightScale * 1.08;
  const targetY = 1.0 * heightScale * 1.08;
  const distance = (modelHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fieldOfView / 2)))) * 1.12;
  return { targetY, distance };
}

export function FitAvatar3D({
  gender,
  activeMeasurement,
  measurements,
  bodyShape,
  fitPreference = "regular",
  unit = "metric",
}: FitAvatar3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const cameraTargetRef = useRef({ y: 1.05, z: 5.9 });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
  const autoRotateRef = useRef(true);
  const [view, setView] = useState<"front" | "side" | "back">("front");
  const initialFigure = useRef({ gender, activeMeasurement, measurements, bodyShape, fitPreference });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(forest);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
    const initialFrame = cameraFrame(initialFigure.current.measurements?.height, camera.fov);
    camera.position.set(0, initialFrame.targetY, initialFrame.distance);
    camera.lookAt(0, initialFrame.targetY, 0);
    cameraRef.current = camera;
    cameraTargetRef.current = { y: initialFrame.targetY, z: initialFrame.distance };

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      cameraRef.current = null;
      host.dataset.webglUnavailable = "true";
      host.setAttribute("role", "status");
      host.setAttribute("aria-label", "Interactive 3D is unavailable on this device. Your size recommendation will still work.");
      return;
    }
    delete host.dataset.webglUnavailable;
    host.setAttribute("role", "application");
    host.setAttribute("aria-label", "Drag to rotate the three-dimensional fit model");
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.setAttribute("aria-hidden", "true");
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xfff6e5, 0x183c30, 2.2));
    const keyLight = new THREE.DirectionalLight(0xffedcf, 3.2);
    keyLight.position.set(-3, 5, 4);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(amber, 95, 10);
    rimLight.position.set(2, 2.7, -2);
    scene.add(rimLight);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.05, 64),
      new THREE.MeshStandardMaterial({ color: 0x254a3c, roughness: 0.82, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.76;
    scene.add(floor);
    const grid = new THREE.GridHelper(5, 24, amber, 0x315747);
    grid.position.y = -0.75;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMaterials.forEach((material) => {
      material.transparent = true;
      material.opacity = 0.2;
    });
    scene.add(grid);

    const model = createFigure(
      initialFigure.current.gender,
      initialFigure.current.activeMeasurement,
      initialFigure.current.measurements,
      initialFigure.current.bodyShape,
      initialFigure.current.fitPreference,
    );
    modelRef.current = model;
    scene.add(model);

    const resizeObserver = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    });
    resizeObserver.observe(host);

    let frame = 0;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const animate = () => {
      frame = window.requestAnimationFrame(animate);
      if (autoRotateRef.current && !dragRef.current.active && !prefersReducedMotion) model.rotation.y += 0.0015;
      const target = cameraTargetRef.current;
      if (prefersReducedMotion) {
        camera.position.y = target.y;
        camera.position.z = target.z;
      } else {
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, target.y, 0.12);
        camera.position.z = THREE.MathUtils.lerp(camera.position.z, target.z, 0.12);
      }
      camera.lookAt(0, camera.position.y, 0);
      if (!prefersReducedMotion) {
        model.scale.x = THREE.MathUtils.lerp(model.scale.x, 1.08, 0.08);
        model.scale.y = THREE.MathUtils.lerp(model.scale.y, 1.08, 0.08);
        model.scale.z = THREE.MathUtils.lerp(model.scale.z, 1.08, 0.08);
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      scene.traverse(disposeObject);
      renderer.dispose();
      renderer.domElement.remove();
      modelRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    const frame = cameraFrame(measurements?.height, camera.fov);
    cameraTargetRef.current = { y: frame.targetY, z: frame.distance };
  }, [measurements?.height]);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    const freshModel = createFigure(gender, activeMeasurement, measurements, bodyShape, fitPreference);
    const oldBody = model.children[0];
    const oldHalo = model.children[1];
    const body = freshModel.children.find((child) => child instanceof THREE.Group);
    const halo = freshModel.children.find((child) => !(child instanceof THREE.Group));
    if (oldBody) {
      model.remove(oldBody);
      oldBody.traverse(disposeObject);
    }
    if (oldHalo) {
      model.remove(oldHalo);
      oldHalo.traverse(disposeObject);
    }
    if (body) model.add(body);
    if (halo) model.add(halo);
  }, [gender, activeMeasurement, measurements, bodyShape, fitPreference]);

  const measurementName = activeMeasurement
    ? measurementNames[activeMeasurement] ?? activeMeasurement.replaceAll("_", " ")
    : "Body proportions";
  const measurementValue = activeMeasurement ? measurements?.[activeMeasurement] : undefined;
  const shownValue = typeof measurementValue === "number"
    ? activeMeasurement === "weight"
      ? `${(unit === "imperial" ? measurementValue * 2.20462 : measurementValue).toFixed(1)} ${unit === "imperial" ? "lb" : "kg"}`
      : activeMeasurement === "height"
        ? `${(unit === "imperial" ? measurementValue / 2.54 : measurementValue).toFixed(1)} ${unit === "imperial" ? "in" : "cm"}`
        : `${(unit === "imperial" ? measurementValue / 2.54 : measurementValue).toFixed(1)} ${unit === "imperial" ? "in" : "cm"}`
    : "Add measurement";
  const shapeLabel = bodyShape ? bodyShape.replaceAll("-", " ") : "not set";
  const fitLabel = fitPreference === "fitted" ? "Close" : fitPreference === "relaxed" ? "Relaxed" : "Classic";

  const setOrientation = (next: "front" | "side" | "back") => {
    setView(next);
    autoRotateRef.current = next === "front";
    if (modelRef.current) {
      const target = next === "front" ? 0 : next === "side" ? Math.PI / 2 : Math.PI;
      modelRef.current.rotation.y = target;
    }
  };

  return (
    <section className="fit-avatar-shell" aria-label="Interactive three-dimensional fit model">
      <div className="fit-avatar-topline">
        <span><i /> LIVE FIT MODEL</span>
        <span>3D · DRAG / ARROWS</span>
      </div>
      <div
        ref={hostRef}
        className="fit-avatar-canvas"
        onPointerDown={(event) => {
          autoRotateRef.current = false;
          dragRef.current = { active: true, lastX: event.clientX, lastY: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!dragRef.current.active || !modelRef.current) return;
          const dx = event.clientX - dragRef.current.lastX;
          const dy = event.clientY - dragRef.current.lastY;
          modelRef.current.rotation.y += dx * 0.009;
          modelRef.current.rotation.x = THREE.MathUtils.clamp(modelRef.current.rotation.x + dy * 0.003, -0.16, 0.16);
          dragRef.current.lastX = event.clientX;
          dragRef.current.lastY = event.clientY;
        }}
        onPointerUp={(event) => {
          dragRef.current.active = false;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onPointerCancel={() => { dragRef.current.active = false; }}
        onKeyDown={(event) => {
          if (!modelRef.current) return;
          const directions: Record<string, [number, number]> = {
            ArrowLeft: [-0.16, 0],
            ArrowRight: [0.16, 0],
            ArrowUp: [0, -0.08],
            ArrowDown: [0, 0.08],
          };
          const direction = directions[event.key];
          if (!direction) return;
          event.preventDefault();
          autoRotateRef.current = false;
          modelRef.current.rotation.y += direction[0];
          modelRef.current.rotation.x = THREE.MathUtils.clamp(modelRef.current.rotation.x + direction[1], -0.16, 0.16);
        }}
        role="application"
        aria-label="Interactive fit model. Drag or use arrow keys to rotate."
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        tabIndex={0}
      >
        <div className="fit-avatar-measurement">{activeMeasurement?.replaceAll("_", " ") ?? "your silhouette"}</div>
        <div className="fit-avatar-crosshair" aria-hidden="true">+</div>
      </div>
      <div className="fit-avatar-controls" role="group" aria-label="Model view">
        {(["front", "side", "back"] as const).map((angle) => (
          <button type="button" className={view === angle ? "is-active" : ""} key={angle} onClick={() => setOrientation(angle)} aria-pressed={view === angle}>
            {angle}
          </button>
        ))}
        <button type="button" className="fit-avatar-reset" onClick={() => setOrientation("front")} aria-label="Reset model view">
          <RotateCcw size={13} />
        </button>
      </div>
      <div className="fit-avatar-readout">
        <div className="fit-avatar-readout-cell">
          <span>BODY FRAME</span>
          <strong>{gender === "women" ? "Women" : "Men"}</strong>
          <small>{bodyShape ? `${shapeLabel} proportions` : "Shape not set yet"}</small>
        </div>
        <div className="fit-avatar-readout-cell">
          <span>FIT PREFERENCE</span>
          <strong>{fitLabel}</strong>
          <small>Ease profile</small>
        </div>
        <div className="fit-avatar-reading">
          <span>LIVE MEASUREMENT</span>
          <div><strong>{measurementName}</strong><b>{shownValue}</b></div>
        </div>
      </div>
      <p className="fit-avatar-caption">
        Illustrative fit model · updates as you answer · not a body scan.
      </p>
    </section>
  );
}
