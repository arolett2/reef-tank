# Tank hardware

Source: modelled from nothing in `build.py` + `hwlib.py` (our own work, no third-party meshes, textures or photos; no licence to record).
Rebuild: `Blender -b --factory-startup --python-exit-code 1 -P assets/hardware/build.py` (deterministic, no inputs).
Evidence: `render.py` writes `turntable.png` (rows: wavemaker, nozzle, weir, probe; columns: view A clay, view A growth mask, view B clay, view B growth mask)
and, with `--mode look --out assets/hardware/look.png`, the GLB's own material.

| Asset | Triangles | Contents |
|---|---|---|
| wavemaker.glb | 24,208 (body 20,744, propeller 2,512, cable 952) | magnet puck with pad and seam, ball mount, knurled ring, motor pod, 13 swirled front ribs, rear intake ribs, shaft, 3 twisted blades |
| nozzle.glb | 24,824 | 10 mm rim saddle, elbow with hose barb, collar, 5 ball-and-socket segments with parting lines, flat fan mouth with 2 vanes |
| weir.glb | 18,816 | 200 x 60 mm comb, 19 slots 6 x 39 mm, 4 mm teeth, stiffening rib, parting line, 2 screw bosses |
| probe.glb | 16,238 | 6 mm steel tip, moulded strain relief, holder, suction cup with pull tab, cable over the rim |

## Runtime notes (differences from the coral contract)
- Origins, sizes, pivots and glass assumptions (10 mm pane) are in `public/assets/hardware/hardware.json`.
- `wavemaker.glb` has three nodes: `wavemaker`, `propeller` (node translation 0,0,0.065; spin about +z) and `cable` (hide it if the pump sits far below the rim).
- One material per GLB: a 40 x 8 px swatch base colour and metal-rough map. UVs only pick a swatch. No tangents, no normal map.
- COLOR_0 is data: r AO, g growth mask, b surface class (0 hard plastic, 0.5 rubber, 1 steel). GLTFLoader and Blender multiply it into base colour
  by default, which turns the parts purple/yellow. Set `vertexColors = false` (or replace the material).

## Known faults
- The growth mask is per vertex (spacing about 2-4 mm): it gives soft patches, not crisp specks. The shader should break it up with fine noise and can scale it down.
- The wavemaker cable ends loose 150 mm above the pump; the nozzle's hose barb and the probe cable end in the air behind the glass.
- The suction cup is opaque black. No LCD readout unit for the thermometer.
- Parts are intersecting solids, not one welded shell (ribs into rings, bosses into plate). Not for printing or booleans.
- Moulded surfaces are perfectly uniform in roughness; no scratches, salt creep or water film.
- Judged only in Cycles on grey, not in the tank or the browser.
