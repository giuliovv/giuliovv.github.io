import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import {
    cameraPosition, color, float, Fn, hash, If, instancedArray, instanceIndex, length, mod, smoothstep,
    time, uniform, uv, vec3,
} from 'three/tsl';
import { drive } from '../../game/drive';
import type { Quality } from '../../game/quality';

const TRAIL_POINTS = 48;

const dot = () => float(1).sub(smoothstep(0.2, 1, length(uv().sub(0.5).mul(2))));

function sprites(count: number) {
    const material = new THREE.SpriteNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.count = count;
    sprite.frustumCulled = false;
    return { sprite, material };
}

/** Sparks thrown from the rear wheels, simulated in a compute shader. */
function createSparks(count: number) {
    const positions = instancedArray(count, 'vec3');
    const velocities = instancedArray(count, 'vec3');
    const lives = instancedArray(count, 'float');

    const emitter = uniform(new THREE.Vector3());
    const forward = uniform(new THREE.Vector3(0, 0, 1));
    const amount = uniform(0);
    const step = uniform(0);
    const seed = uniform(0, 'uint');

    const reset = Fn(() => {
        positions.element(instanceIndex).assign(vec3(0, -100, 0));
        lives.element(instanceIndex).assign(0);
    })().compute(count);

    const update = Fn(() => {
        const position = positions.element(instanceIndex);
        const velocity = velocities.element(instanceIndex);
        const life = lives.element(instanceIndex);
        const random = (offset: number) => hash(instanceIndex.add(seed).add(offset * 7919));

        life.subAssign(step);

        If(life.lessThanEqual(0).and(random(0).lessThan(amount.mul(0.03))), () => {
            const side = hash(instanceIndex).lessThan(0.5).select(float(-1), float(1));
            const right = vec3(forward.z, 0, forward.x.negate());
            position.assign(
                emitter.add(right.mul(side.mul(1.05).add(random(1).sub(0.5).mul(0.3))))
                    .add(vec3(0, random(2).mul(0.25).add(0.05), 0)),
            );
            velocity.assign(
                forward.mul(random(3).mul(-7).sub(2))
                    .add(vec3(random(4).sub(0.5).mul(2.5), random(5).mul(2.5), random(6).sub(0.5).mul(2.5))),
            );
            life.assign(random(7).mul(0.9).add(0.3));
        }).Else(() => {
            velocity.y.subAssign(step.mul(3));
            position.addAssign(velocity.mul(step));
        });
    })().compute(count);

    const { sprite, material } = sprites(count);
    const life = lives.toAttribute();
    material.positionNode = positions.toAttribute();
    material.scaleNode = life.max(0).mul(0.075);
    material.colorNode = color(0x39d5ff).mul(3);
    material.opacityNode = dot().mul(life.clamp(0, 1));

    return { sprite, reset, update, emitter, forward, amount, step, seed };
}

/** Drifting dust that wraps around the camera, which gives the air some depth. */
function createMotes(count: number) {
    const { sprite, material } = sprites(count);
    const size = vec3(60, 18, 60);
    const home = vec3(hash(instanceIndex), hash(instanceIndex.add(1)), hash(instanceIndex.add(2))).mul(size);
    const drifted = home.add(vec3(time.mul(0.4), time.mul(-0.25), 0));
    const wrapped = mod(drifted.sub(cameraPosition), size).sub(size.mul(0.5)).add(cameraPosition);

    material.positionNode = wrapped;
    material.scaleNode = hash(instanceIndex.add(3)).mul(0.07).add(0.02);
    material.colorNode = color(0x6fd8ff);
    material.opacityNode = dot().mul(0.5);
    return sprite;
}

/** A fading ribbon that records where one tail lamp has been. */
function createTrail(side: number) {
    const positions = new Float32Array(TRAIL_POINTS * 2 * 3);
    const uvs = new Float32Array(TRAIL_POINTS * 2 * 2);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_POINTS; i++) {
        uvs.set([i / (TRAIL_POINTS - 1), 0, i / (TRAIL_POINTS - 1), 1], i * 4);
        if (i < TRAIL_POINTS - 1) {
            const a = i * 2;
            indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }

    const geometry = new THREE.BufferGeometry();
    const attribute = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', attribute);
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const material = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
    });
    material.colorNode = color(0xff1650).mul(2.5);
    material.opacityNode = uv().x.oneMinus().pow(2).mul(uv().y.sub(0.5).abs().mul(2).oneMinus());

    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;

    const lamp = new THREE.Vector3();
    let started = false;
    const update = () => {
        lamp.set(-drive.forward.z, 0, drive.forward.x)
            .multiplyScalar(side * 0.7)
            .add(drive.position)
            .addScaledVector(drive.forward, -2.2);

        // Shift the history along by one point, then write the newest one.
        positions.copyWithin(6, 0, positions.length - 6);
        positions.set([lamp.x, 0.6, lamp.z, lamp.x, 0.76, lamp.z], 0);
        if (!started) {
            for (let i = 1; i < TRAIL_POINTS; i++) positions.copyWithin(i * 6, 0, 6);
            started = true;
        }
        attribute.needsUpdate = true;
    };

    return { mesh, update };
}

export function Particles({ quality }: { quality: Quality }) {
    const renderer = useThree((state) => state.gl) as unknown as THREE.WebGPURenderer;
    const sparks = useMemo(() => createSparks(quality.sparks), [quality]);
    const motes = useMemo(() => createMotes(quality.motes), [quality]);
    const trails = useMemo(() => [createTrail(-1), createTrail(1)], []);

    useEffect(() => {
        renderer.compute(sparks.reset);
    }, [renderer, sparks]);

    useFrame((_, delta) => {
        const rush = Math.abs(drive.speed);
        sparks.emitter.value.copy(drive.position).addScaledVector(drive.forward, -1.5);
        sparks.forward.value.copy(drive.forward);
        sparks.amount.value = quality.reducedMotion ? 0 : rush > 0.08 ? rush : 0;
        sparks.step.value = Math.min(delta, 1 / 20);
        sparks.seed.value = (sparks.seed.value + 104729) % 1000003;
        renderer.compute(sparks.update);

        for (const trail of trails) trail.update();
    });

    return (
        <>
            <primitive object={sparks.sprite} />
            <primitive object={motes} />
            {trails.map((trail, i) => (
                <primitive key={i} object={trail.mesh} />
            ))}
        </>
    );
}
