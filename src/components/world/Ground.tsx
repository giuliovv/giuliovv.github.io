import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import {
    abs, color, dot, exp, float, fract, fwidth, max, min, mx_noise_float, positionWorld, reflector,
    smoothstep, step, uniform, uv, vec2, vec3,
} from 'three/tsl';
import { curve, drive, ROAD_HALF_WIDTH, trackLength } from '../../game/drive';
import type { Quality } from '../../game/quality';

const SEGMENTS = 600;

/** A flat ribbon following the track: u runs across it, v is metres along it. */
function roadGeometry() {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const point = new THREE.Vector3();
    const tangent = new THREE.Vector3();

    for (let i = 0; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS;
        curve.getPointAt(u, point);
        curve.getTangentAt(u, tangent);
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        for (const [offset, across] of [[ROAD_HALF_WIDTH, 0], [-ROAD_HALF_WIDTH, 1]]) {
            positions.push(point.x + side.x * offset, 0.02, point.z + side.z * offset);
            uvs.push(across, u * trackLength);
        }
        if (i < SEGMENTS) {
            const a = i * 2;
            indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function edgeGeometry(offset: number) {
    const points = Array.from({ length: SEGMENTS }, (_, i) => {
        const u = i / SEGMENTS;
        const tangent = curve.getTangentAt(u);
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
        return curve.getPointAt(u).addScaledVector(side, offset).setY(0.12);
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), SEGMENTS, 0.11, 8, true);
}

export function Ground({ quality }: { quality: Quality }) {
    const world = useMemo(() => {
        const carPosition = uniform(new THREE.Vector3());
        const carForward = uniform(new THREE.Vector3(0, 0, 1));

        // Planar reflection, skipped on the low tier.
        const mirror = quality.low ? null : reflector({ resolutionScale: 0.5 });
        const puddle = smoothstep(-0.25, 0.45, mx_noise_float(positionWorld.xz.mul(0.18)));
        const ripple = vec2(
            mx_noise_float(positionWorld.xz.mul(2.4)),
            mx_noise_float(positionWorld.xz.mul(2.4).add(17)),
        );

        let reflection = vec3(0, 0, 0) as unknown as ReturnType<typeof vec3>;
        if (mirror) {
            mirror.target.rotateX(-Math.PI / 2);
            mirror.uvNode = mirror.uvNode!.add(ripple.mul(puddle.oneMinus().mul(0.006).add(0.001)));
            reflection = mirror.rgb as unknown as ReturnType<typeof vec3>;
        }

        // Ground outside the road: a fine neon grid.
        const cell = positionWorld.xz.div(8);
        const lines = abs(fract(cell.sub(0.5)).sub(0.5)).div(fwidth(cell));
        const grid = float(1).sub(min(min(lines.x, lines.y), 1));
        const near = exp(positionWorld.xz.sub(carPosition.xz).length().mul(-0.035));

        const ground = new THREE.MeshBasicNodeMaterial();
        ground.colorNode = vec3(0.0006, 0.0006, 0.002)
            .add(color(0x0a6f8f).mul(grid).mul(near.mul(0.9).add(0.12)));

        // Wet asphalt with lane markings and a headlight pool.
        const along = uv().y;
        const across = uv().x;
        const dash = step(abs(across.sub(0.5)), 0.007).mul(step(fract(along.div(4)), 0.5));
        const edge = max(step(abs(across.sub(0.05)), 0.006), step(abs(across.sub(0.95)), 0.006));
        const toPixel = positionWorld.xz.sub(carPosition.xz);
        const ahead = dot(toPixel, carForward.xz);
        const sideways = abs(toPixel.x.mul(carForward.z).sub(toPixel.y.mul(carForward.x)));
        const beam = smoothstep(1, 4, ahead)
            .mul(exp(ahead.mul(-0.11)))
            .mul(exp(sideways.mul(sideways).mul(-0.18)));
        const grain = mx_noise_float(positionWorld.xz.mul(14)).mul(0.006);

        const road = new THREE.MeshBasicNodeMaterial();
        road.colorNode = color(0x07070d)
            .add(grain)
            .add(reflection.mul(puddle.mul(0.55).add(0.18)))
            .add(color(0x9fdcff).mul(beam).mul(0.22))
            .add(color(0xff2a9d).mul(dash).mul(1.6))
            .add(color(0x00d8ff).mul(edge).mul(0.9));

        const neon = (hex: number) => {
            const material = new THREE.MeshBasicNodeMaterial();
            // Brightness pulses run along the edge.
            const pulse = smoothstep(0.85, 1, fract(uv().x.mul(36))).mul(2);
            material.colorNode = color(hex).mul(pulse.add(0.9));
            return material;
        };

        return {
            carPosition,
            carForward,
            mirror,
            ground,
            road,
            roadGeometry: roadGeometry(),
            left: new THREE.Mesh(edgeGeometry(ROAD_HALF_WIDTH), neon(0x00f0ff)),
            right: new THREE.Mesh(edgeGeometry(-ROAD_HALF_WIDTH), neon(0xff2a9d)),
        };
    }, [quality]);

    useFrame(() => {
        world.carPosition.value.copy(drive.position);
        world.carForward.value.copy(drive.forward);
    });

    return (
        <>
            {world.mirror && <primitive object={world.mirror.target} />}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 20]} material={world.ground}>
                <planeGeometry args={[600, 600]} />
            </mesh>
            <mesh geometry={world.roadGeometry} material={world.road} />
            <primitive object={world.left} />
            <primitive object={world.right} />
        </>
    );
}
