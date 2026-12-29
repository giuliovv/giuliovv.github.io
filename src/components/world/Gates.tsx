import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import { atan, color, float, fract, length, smoothstep, time, uniform, uv } from 'three/tsl';
import { curve, drive } from '../../game/drive';
import { stops } from '../../data/stops';

/** Year sign drawn on a 2D canvas, used as a texture. */
function label(text: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const context = canvas.getContext('2d')!;
    context.font = 'italic 700 120px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.shadowColor = '#00e5ff';
    context.shadowBlur = 24;
    context.fillStyle = '#e8fbff';
    context.fillText(text, 256, 100);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function buildGate(year: string, index: number) {
    const position = new THREE.Vector3(...stops[index].position);
    const tangent = curve.getTangent(index / stops.length);
    const group = new THREE.Group();
    group.position.copy(position);
    group.lookAt(position.clone().add(tangent));

    /** 0 when the car is far away, 1 while it is crossing. */
    const energy = uniform(0);
    const hex = index % 2 === 0 ? 0x00f0ff : 0xff2a9d;

    const frame = new THREE.MeshBasicNodeMaterial();
    frame.colorNode = color(hex).mul(energy.mul(0.8).add(1));
    group.add(new THREE.Mesh(new THREE.TorusGeometry(5, 0.14, 12, 6), frame));

    const dashes = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    dashes.colorNode = color(hex).mul(1.2);
    dashes.opacityNode = smoothstep(0.55, 0.6, fract(uv().x.mul(24).sub(time.mul(0.6))));
    const outer = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.05, 8, 96), dashes);
    group.add(outer);

    // Energy membrane: rings that ripple outwards as the car passes.
    const membrane = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
    });
    const centred = uv().sub(0.5).mul(2);
    const radius = length(centred);
    const rings = smoothstep(0.8, 1, fract(radius.mul(5).sub(time.mul(0.8))));
    const sweep = fract(atan(centred.y, centred.x).div(Math.PI * 2).add(time.mul(0.2)));
    membrane.colorNode = color(hex);
    membrane.opacityNode = smoothstep(0.35, 1, radius)
        .mul(rings.mul(0.12).add(sweep.pow(4).mul(0.08)).add(float(0.015)))
        .mul(energy.mul(1.2).add(0.6));
    group.add(new THREE.Mesh(new THREE.CircleGeometry(4.9, 6), membrane));

    const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.5, 1.7),
        new THREE.MeshBasicMaterial({ map: label(year), transparent: true, depthWrite: false }),
    );
    sign.position.y = 6.8;
    sign.rotation.y = Math.PI;
    group.add(sign);

    return { group, outer, energy, position };
}

export function Gates() {
    const gates = useMemo(() => stops.map((stop, i) => buildGate(stop.year, i)), []);

    useFrame((_, delta) => {
        for (const gate of gates) {
            const target = Math.max(0, 1 - gate.position.distanceTo(drive.position) / 12);
            gate.energy.value += (target - gate.energy.value) * (1 - Math.exp(-6 * delta));
            gate.outer.rotation.z += delta * (0.15 + gate.energy.value * 1.5);
        }
    });

    return (
        <>
            {gates.map((gate, i) => (
                <primitive key={i} object={gate.group} />
            ))}
        </>
    );
}
