<script lang="ts">
  import { onMount } from 'svelte';
  import * as T from 'three';
  import type { GarmentSpace } from '../lib/garment-space';
  import { buildGarmentInterior, overviewCamera } from '../lib/rig3d/garment-interior';
  import { createGarmentStage } from '../lib/rig3d/garment-stage';
  import { currentArtStyle } from '../lib/art-style.svelte';
  let {
    space,
    project,
    choose,
    unavailable,
  }: { space: GarmentSpace; project: (points: { x: number; y: number }[]) => void; choose: (id: string) => void; unavailable: () => void } = $props();
  let canvas: HTMLCanvasElement;
  // One static scene for this version of the room. The parent keys it by
  // the layout. Selection, focus and changing a copy do not need a repaint.
  onMount(() => {
    let stage: ReturnType<typeof createGarmentStage> | undefined;
    const element = canvas;
    const room = space;
    const fail = () => unavailable();
    try {
      stage = createGarmentStage(element, [], currentArtStyle().render);
      const { camera, paint } = stage;
      const { eye, vertical, horizontal } = overviewCamera(camera, room);
      const set = buildGarmentInterior(stage, room, eye);
      const draw = () => {
        if (!element.clientWidth || !element.clientHeight) return;
        try {
          paint(vertical, horizontal);
          project(
            room.anchors.map((a) => {
              const p = new T.Vector3(a.x, a.height + 0.1, a.z).project(camera);
              return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
            }),
          );
        } catch {
          fail();
        }
      };
      function select(e: MouseEvent) {
        const rect = element.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2(((e.clientX - rect.left) * 2) / rect.width - 1, 1 - ((e.clientY - rect.top) * 2) / rect.height), camera);
        const hit = ray.intersectObject(set.group, false)[0];
        if (hit?.instanceId === undefined) return;
        const id = set.hit(hit.instanceId);
        if (id !== undefined) choose(id);
      }
      const observer = new ResizeObserver(draw);
      element.addEventListener('click', select);
      element.addEventListener('webglcontextlost', fail);
      observer.observe(element);
      return () => {
        observer.disconnect();
        element.removeEventListener('click', select);
        element.removeEventListener('webglcontextlost', fail);
        stage?.dispose(true);
      };
    } catch {
      stage?.dispose();
      fail();
    }
  });
</script>

<canvas bind:this={canvas} aria-label={'3D view of ' + space.name + '. Use the numbered buttons to select a location.'}></canvas>

<style>
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    background: #161f30;
  }
</style>
