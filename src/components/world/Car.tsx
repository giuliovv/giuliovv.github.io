import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { color, float, length, smoothstep, uniform, uv } from 'three/tsl';
import { drive } from '../../game/drive';

/** A cross-section of the body: position along the car, half widths and heights. */
type Station = [z: number, halfWidth: number, bottom: number, top: number, topHalfWidth: number];

/** Skins a low-poly hull over a series of cross-sections. */
function loft(stations: Station[]) {
    const rings = stations.map(([z, w, bottom, top, topW]) => {
        const shoulder = bottom + (top - bottom) * 0.65;
        const half = [
            [w * 0.85, bottom],
            [w, bottom + (top - bottom) * 0.25],
            [w * 0.96, shoulder],
            [topW, top],
        ];
        const ring = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
        return ring.map(([x, y]) => new THREE.Vector3(x, y, z));
    });

    const vertices: number[] = [];
    const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
        vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    const sides = rings[0].length;

    for (let i = 0; i < rings.length - 1; i++) {
        for (let j = 0; j < sides; j++) {
            const k = (j + 1) % sides;
            triangle(rings[i][j], rings[i][k], rings[i + 1][j]);
            triangle(rings[i][k], rings[i + 1][k], rings[i + 1][j]);
        }
    }
    for (let j = 1; j < sides - 1; j++) {
        triangle(rings[0][0], rings[0][j + 1], rings[0][j]);
        const last = rings[rings.length - 1];
        triangle(last[0], last[j], last[j + 1]);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    return geometry;
}

const body: Station[] = [
    [-2.15, 0.98, 0.34, 0.82, 0.82],
    [-1.55, 1.08, 0.24, 0.92, 0.86],
    [-0.75, 0.9, 0.2, 0.78, 0.72],
    [0.55, 0.88, 0.2, 0.7, 0.66],
    [1.35, 1.02, 0.22, 0.68, 0.62],
    [2.3, 0.72, 0.22, 0.38, 0.5],
];

const canopy: Station[] = [
    [-1.45, 0.55, 0.78, 0.9, 0.3],
    [-0.55, 0.66, 0.72, 1.28, 0.36],
    [0.15, 0.64, 0.68, 1.26, 0.34],
    [1.05, 0.48, 0.64, 0.72, 0.3],
];

const WHEEL_RADIUS = 0.42;

function buildCar() {
    const car = new THREE.Group();
    const braking = uniform(0);

    const paint = new THREE.MeshPhysicalNodeMaterial({
        color: 0x3a4470,
        metalness: 0.85,
        roughness: 0.28,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        flatShading: true,
        side: THREE.DoubleSide,
    });
    const glass = new THREE.MeshPhysicalNodeMaterial({
        color: 0x02060c,
        metalness: 1,
        roughness: 0.05,
        flatShading: true,
        side: THREE.DoubleSide,
    });
    const glow = (hex: number, intensity: number) => {
        const material = new THREE.MeshBasicNodeMaterial();
        material.colorNode = color(hex).mul(intensity);
        return material;
    };
    const cyan = glow(0x00f0ff, 2.2);
    const white = glow(0xdff6ff, 3);
    const red = new THREE.MeshBasicNodeMaterial();
    red.colorNode = color(0xff1650).mul(braking.mul(3).add(2.2));

    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        car.add(mesh);
        return mesh;
    };
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

    add(loft(body), paint);
    add(loft(canopy), glass);

    // Light bars, side strips, splitter and wing.
    add(box(1.7, 0.07, 0.05), red, 0, 0.68, -2.18);
    add(box(0.42, 0.05, 0.06), white, 0.4, 0.36, 2.31);
    add(box(0.42, 0.05, 0.06), white, -0.4, 0.36, 2.31);
    for (const side of [-1, 1]) {
        add(box(0.04, 0.05, 1.7), cyan, side * 0.93, 0.34, 0.05);
        add(box(0.07, 0.38, 0.2), paint, side * 0.65, 1.0, -1.85);
    }
    add(box(2.1, 0.06, 0.45), paint, 0, 1.2, -1.95);
    add(box(2.1, 0.03, 0.04), cyan, 0, 1.2, -2.18);
    add(box(1.9, 0.06, 0.5), paint, 0, 0.2, 2.05);
    add(box(1.8, 0.14, 0.2), paint, 0, 0.32, -2.1);

    // Wheels: dark tyre, glowing rim and spokes that show the spin.
    const tyre = new THREE.MeshStandardNodeMaterial({ color: 0x08080b, roughness: 0.75 });
    const wheels: THREE.Group[] = [];
    for (const [x, z] of [[1.02, 1.45], [-1.02, 1.45], [1.06, -1.4], [-1.06, -1.4]]) {
        const wheel = new THREE.Group();
        wheel.position.set(x, WHEEL_RADIUS, z);
        const tread = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.36, 28), tyre);
        tread.rotation.z = Math.PI / 2;
        wheel.add(tread);
        const face = Math.sign(x) * 0.19;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 8, 32), cyan);
        rim.rotation.y = Math.PI / 2;
        rim.position.x = face;
        wheel.add(rim);
        for (let i = 0; i < 3; i++) {
            const spoke = new THREE.Mesh(box(0.02, 0.56, 0.035), cyan);
            spoke.rotation.x = (i * Math.PI) / 3;
            spoke.position.x = face;
            wheel.add(spoke);
        }
        car.add(wheel);
        wheels.push(wheel);
    }

    // Soft light spilled under the car.
    const underglow = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    underglow.colorNode = color(0x00bfff);
    underglow.opacityNode = float(1).sub(smoothstep(0, 1, length(uv().sub(0.5).mul(2)))).mul(0.45);
    add(new THREE.PlaneGeometry(4.2, 6.4), underglow, 0, 0.06, 0).rotation.x = -Math.PI / 2;

    return { car, wheels, braking };
}

export function Car() {
    const { car, wheels, braking } = useMemo(buildCar, []);
    const target = useMemo(() => new THREE.Vector3(), []);
    const previous = useMemo(() => ({ speed: 0 }), []);

    useFrame((_, delta) => {
        car.position.copy(drive.position);
        car.lookAt(target.copy(drive.position).add(drive.forward));

        const spin = (drive.speed * 18 * delta) / WHEEL_RADIUS;
        for (const wheel of wheels) wheel.rotation.x += spin;

        const slowing = Math.abs(drive.speed) < previous.speed - 0.002 ? 1 : 0;
        previous.speed = Math.abs(drive.speed);
        braking.value += (slowing - braking.value) * (1 - Math.exp(-10 * delta));
    });

    return <primitive object={car} />;
}
