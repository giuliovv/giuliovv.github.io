import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import {
    abs, color, exp, float, floor, fog, hash, mix, positionWorldDirection, rangeFogFactor, smoothstep, vec3,
} from 'three/tsl';

/** Sky, fog, lights and the environment the metal surfaces reflect. */
export function Atmosphere() {
    const scene = useThree((state) => state.scene) as THREE.Scene;
    const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;

    useEffect(() => {
        const dir = positionWorldDirection.normalize();
        const height = dir.y;

        const base = mix(color(0x070718), color(0x010104), smoothstep(0, 0.45, height));
        const horizon = exp(abs(height).mul(-14));
        const hue = mix(color(0xff1f8f), color(0x00c8ff), smoothstep(-0.6, 0.6, dir.x));
        const cell = floor(dir.mul(260));
        const star = smoothstep(0.9965, 1, hash(cell.x.add(cell.y.mul(157)).add(cell.z.mul(113))))
            .mul(smoothstep(0.03, 0.2, height));

        scene.backgroundNode = base.add(hue.mul(horizon).mul(0.22)).add(vec3(float(0.9)).mul(star));
        scene.fogNode = fog(color(0x080616), rangeFogFactor(35, 150));

        // A tiny studio of neon bars, baked into an environment map.
        const studio = new THREE.Scene();
        studio.background = new THREE.Color(0x05050c);
        const bar = (hex: number, intensity: number, w: number, h: number, x: number, y: number, z: number) => {
            const material = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide });
            material.color.multiplyScalar(intensity);
            const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
            mesh.position.set(x, y, z);
            mesh.lookAt(0, 0, 0);
            studio.add(mesh);
        };
        bar(0x00e5ff, 4, 12, 1, -6, 2, 0);
        bar(0xff2a9d, 4, 12, 1, 6, 2, 0);
        bar(0xffffff, 2, 8, 2, 0, 7, 0);
        bar(0x3050ff, 1.5, 10, 3, 0, 1, -8);

        const pmrem = new THREE.PMREMGenerator(renderer);
        const environment = pmrem.fromScene(studio);
        scene.environment = environment.texture;
        pmrem.dispose();

        return () => {
            scene.environment = null;
            environment.dispose();
        };
    }, [scene, renderer]);

    return (
        <>
            <hemisphereLight args={['#5566aa', '#120818', 0.8]} />
            <directionalLight position={[8, 14, -6]} intensity={0.6} color="#bcd4ff" />
        </>
    );
}
