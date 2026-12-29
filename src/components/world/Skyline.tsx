import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import {
    abs, color, floor, fract, hash, instanceIndex, mix, normalLocal, step, time, uv, vec2, vec3,
} from 'three/tsl';
import { curve } from '../../game/drive';

const COUNT = 220;

/** Deterministic pseudo-random numbers, so the city is the same on every visit. */
function random(seed: number) {
    const x = Math.sin(seed * 127.1) * 43758.5453;
    return x - Math.floor(x);
}

export function Skyline() {
    const towers = useMemo(() => {
        const samples = curve.getPoints(160);
        const transforms: THREE.Matrix4[] = [];

        for (let seed = 1; transforms.length < COUNT && seed < 4000; seed++) {
            const x = -100 + random(seed) * 200;
            const z = -80 + random(seed + 0.5) * 200;
            const clearance = Math.min(...samples.map((p) => Math.hypot(p.x - x, p.z - z)));
            if (clearance < 17) continue;

            const width = 2 + random(seed + 1) * 4;
            const height = 3 + random(seed + 2) ** 3 * Math.min(30, clearance * 0.8);
            transforms.push(
                new THREE.Matrix4().compose(
                    new THREE.Vector3(x, height / 2, z),
                    new THREE.Quaternion(),
                    new THREE.Vector3(width, height, width),
                ),
            );
        }

        const material = new THREE.MeshBasicNodeMaterial();
        const windows = floor(uv().mul(vec2(6, 22)));
        const lit = step(
            0.86,
            hash(windows.x.add(windows.y.mul(31)).add(instanceIndex.mul(997)).add(floor(time.mul(0.15)))),
        );
        const frame = step(abs(fract(uv().x.mul(6)).sub(0.5)), 0.25)
            .mul(step(abs(fract(uv().y.mul(22)).sub(0.5)), 0.2));
        const sides = step(abs(normalLocal.y), 0.5);
        const tint = mix(color(0x00b7ff), color(0xff2a9d), step(0.7, hash(instanceIndex)));
        const roofLine = step(0.985, uv().y).mul(sides);

        material.colorNode = vec3(0.0012, 0.0012, 0.005)
            .add(tint.mul(lit).mul(frame).mul(sides).mul(0.55))
            .add(tint.mul(roofLine).mul(0.9));

        const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, transforms.length);
        transforms.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.computeBoundingSphere();
        return mesh;
    }, []);

    return <primitive object={towers} />;
}
