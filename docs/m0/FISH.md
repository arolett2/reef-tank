# Fish: build and behaviour spec

For M2 (first clownfish) and M3 (all fish). Written 2026-12-21. Tank assumed 120 x 60 x 50 cm (PLAN.md).

**How to read the marks.** `[n]` = sourced, list at the end. `P` = read off one photo per species by sampling its pixels along the snout-tail line; about +/-0.02 SL, more for fins. `E` = estimate, an art-directable starting value. `C` = calculated from sourced values. No published swimming kinematics were found for any of the three species, so every species-specific beat frequency here is `E`.

**Units.** SL = standard length, snout to end of the tail peduncle. TL = SL plus tail fin. `s` = distance from snout / SL. `v` = height above the snout-peduncle axis / SL. Left and right are the fish's own.

## 1. Numbers at a glance

| | *A. ocellaris* | *Z. flavescens* | *C. viridis* |
|---|---|---|---|
| Count | 2 | 1 | 7 |
| Maximum TL | 11 cm [1] | 20 cm [5]; 8-16 typical [6] | about 10 cm [8] |
| **Build TL** | **female 8.0, male 6.0 cm** E (average 8 cm [3]) | **14.0 cm** E | **5.5-7.0 cm**, one size each E |
| TL / SL | 1.19 P | 1.14 P | 1.14 at fork, 1.28 at tips E |
| Body depth in SL | 2.1-2.4 [2] | 1.4-1.75 [5] | 2.0-2.1 [8] |
| **Built depth / SL** | 0.440 (2.27) | 0.571 (1.75) | 0.478 (2.09) |
| Built full width / SL | 0.214 E | 0.132 (adult 1-2 cm thick [7]) | 0.176 E |
| Dorsal | X-XI, 13-17 [2]; **use XI,15** | IV-V, 23-26 [6]; **use V,25** | XII, 9-11 [9]; **use XII,10** |
| Anal | II, 11-13 [2]; **II,12** | III, 19-22 [6]; **III,20** | II, 9-11 [9]; **II,10** |
| Pectoral | 16-18 [2]; **17** | 14-16 [6]; **15** | 16-18 [8]; **17** |
| Pelvic | I,5 E | I,5 [6] | I,5 E |
| Tail | rounded [3] | rounded to truncate [6] | forked P |
| Scales | ctenoid, 34-48 on lateral line [2] | very fine, velvety; pitch SL/130 E | 15-16 lateral-line scales [8]; flank pitch SL/27 E |

- Female larger than male is sourced [1]. The 0.75 length ratio is E; groups of the related *A. frenatus* gave 76/105, 81/110 and 83/112 mm [10].
- [8] prints the chromis dorsal as "VII" spines; [9] gives 12 and the genus range is 12-15 [11]. Treat VII as a misprint.

## 2. Body stations

`top`, `bot` = height above and below the axis; `hw` = half-width. All / SL. **Median fins excluded.** Shape: E, fitted to photo outlines (P) and to the sourced depths. Cross-section is a superellipse, power 2.3 (E).

**Clownfish**: blunt convex head, thick peduncle.

| s | 0 | .02 | .05 | .10 | .15 | .20 | .28 | .36 | .45 | .55 | .65 | .75 | .85 | .92 | 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| top | .012 | .052 | .095 | .150 | .188 | .215 | .242 | .255 | .254 | .238 | .208 | .168 | .122 | .098 | .092 |
| bot | .012 | .040 | .068 | .100 | .125 | .145 | .168 | .182 | .186 | .178 | .158 | .130 | .102 | .088 | .084 |
| hw | .010 | .030 | .050 | .072 | .088 | .098 | .106 | .107 | .102 | .092 | .077 | .058 | .040 | .029 | .020 |

**Yellow tang**: long narrow snout, high forehead, disc body, thin peduncle.

| s | 0 | .03 | .07 | .12 | .17 | .22 | .30 | .38 | .46 | .54 | .62 | .70 | .78 | .86 | .93 | 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| top | .014 | .030 | .055 | .118 | .195 | .255 | .302 | .322 | .325 | .312 | .284 | .240 | .180 | .110 | .060 | .054 |
| bot | .014 | .034 | .056 | .090 | .128 | .165 | .212 | .240 | .246 | .238 | .216 | .184 | .140 | .090 | .052 | .048 |
| hw | .008 | .014 | .022 | .034 | .045 | .054 | .063 | .066 | .064 | .058 | .050 | .040 | .030 | .021 | .015 | .012 |

**Chromis**: symmetrical oval, small upturned mouth.

| s | 0 | .03 | .07 | .12 | .18 | .25 | .33 | .41 | .50 | .60 | .70 | .80 | .88 | .95 | 1 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| top | .010 | .072 | .112 | .150 | .186 | .214 | .233 | .240 | .234 | .208 | .166 | .116 | .082 | .070 | .072 |
| bot | .012 | .052 | .090 | .138 | .180 | .212 | .232 | .238 | .232 | .204 | .160 | .110 | .078 | .066 | .068 |
| hw | .008 | .028 | .046 | .062 | .076 | .085 | .088 | .086 | .079 | .066 | .050 | .034 | .024 | .017 | .013 |

## 3. Fins

Positions / SL. Clown and tang median-fin extents follow P; heights are the **erect** pose and are E. Build erect, fold in the shader.

| Fin | Clownfish | Yellow tang | Chromis |
|---|---|---|---|
| Dorsal base | s .27-.90 | s .24-.93 | s .28-.80 |
| Dorsal height | spines .10-.12, slight dip .085 at s .60, soft lobe .15 at s .80, rounded | spine 1 .05, rising to .18 by first soft rays, long even sail, rounded rear corner | spines .10, soft lobe .15, pointed rear |
| Membrane notch between spines | .25 of spine length | .10 | .30 |
| Anal | s .61-.86, height .15, rounded | s .42-.92, height .15, mirrors dorsal | s .58-.80, height .14, pointed |
| Pectoral base | s .29, v -.02, base length .10 | s .27, v -.03, base length .08 | s .27, v -.01, base length .08 |
| Pectoral blade | length .25, broad round paddle | length .24, **upper rays longest [6]**, wing-like | length .26, rounded wing |
| Pectoral base line | 60 deg from horizontal | 50 deg | 45 deg |
| Pelvic | s .30, v -.17, length .22, wide | s .27, v -.19, length .20, pointed | s .30, v -.21, length .24; **first soft ray extends past the margin [12]** |
| Tail | length .19, height .30 spread, round | centre .14, corners .16, height .34 spread | fork centre .14, tips .30, tip span .42 |
| Extra | - | **white spine sheath [5]** each side: s .955, v 0, length .045, height .010, lying in a shallow groove | - |

**Ray modelling (E):** spines are single tapered rods. Soft rays split once at 55% and again at 80% of length. Ray ridges go in the mesh at 4 columns per ray interval; branching goes in the normal and thickness maps. Fin root thickness .006 SL, edge .0008 SL.

### Eyes and head

| | Clownfish | Yellow tang | Chromis |
|---|---|---|---|
| Centre s, v (P) | .127, .084 | .226, .167 | .11, .035 |
| Eye diameter / SL (E) | .080 | .075 | .085 |
| Pupil / eye (E) | .50 | .50 | .48 |
| Rings outward from pupil (E) | black; thin gold line; orange-copper iris; thin dark rim | black; thin pale gold line; yellow iris, slightly darker than body | black; thin gold line; silver-blue iris, green-blue upper arc |
| Bulge beyond body / eye dia. (E) | .18 | .12 | .20 |
| Mouth (E) | s 0-.055, slightly below axis, thick pale lip | s 0-.025, tiny, at snout tip | s 0-.045, angled 40 deg up |
| Gill-cover edge (E) | arc through s .27 at axis | arc through s .25 | arc through s .25 |

Build the eye as three parts: recessed iris disc, black pupil opening with a dark sphere behind, clear cornea dome. The pupil should have a slight forward point (E). Eyes counter-rotate against body yaw by up to 15 deg so gaze stays steady (E).

## 4. Colour and material

Colours are sRGB albedo under neutral light (E). Never sample them from blue-lit tank photos; the tank lights add that shift.

### Clownfish

Orange with three white bars, each outlined in black; the middle bar bulges forward toward the head [1][2]. Black outlines are **thinner than in *A. percula*** and all fins are edged in fine black [1].

Bar edges, front s to rear s, at each height (P). Interpolate smoothly, then add noise of .004 SL (E) so the two sides differ.

| Head bar: v | front-rear s | Middle bar: v | front-rear s | Tail bar: v | front-rear s |
|---|---|---|---|---|---|
| +.17 | .10-.205 | +.265 | .54-.65 | +.12 | .915-1.01 |
| +.12 | .157-.23 | +.19 | .52-.64 | +.07 | .93-.99 |
| +.05 | .205-.265 | +.12 | .46-.63 | 0 | .915-.975 |
| 0 | .205-.25 | **+.07** | **.42-.615** | -.05 | .905-.965 |
| -.07 | .19-.23 | +.025 | .495-.625 | -.09 | .905-.95 |
| -.10 | .18-.24 | -.05 | .52-.625 | | |
| | | -.145 | .54-.615 | | |

- The head bar passes just behind the eye [1]. The middle bar continues up into the dorsal fin (P).
- Black outline: .010-.015 SL on front edges, .006-.010 on rear edges, soft over .003 (E, checked against P).

| Region | Colour (E) |
|---|---|
| Flank | #E8641A; back #C94A12; throat and belly #F59A3C |
| Snout and lips | #F0893A |
| White bars | #F2F1EA, faint blue #DDE8EE at edges |
| Black | #0E0C0C, never pure 0 |
| All fins | body orange at root, #F07A1E mid; black band .015 SL just inside the edge; clear-white margin .004 SL |
| Tail | as fins, but white margin .020 SL (P) |

**White is matte, not metallic.** Its platelets are about 0.5 um long and arranged radially round the cell nucleus, which the authors link to the matte look; orange skin has no platelet cells [13]. Use zero iridescence on this fish.

### Yellow tang

Uniform bright yellow; the only other mark by day is the white tail-spine sheath [5][3b].

| Region | Colour (E) |
|---|---|
| Flank | #F7D417; back #EDC20C; belly #FBE044 |
| Snout, around eye | #E9BE12 |
| Fins | #F9DA2A, thinner and slightly greener at edge |
| Spine sheath | #F7F6EF |

- Never flat yellow: vary value by +/-6% at scale-row and 2-3 cm patch size. Add a faint lateral line and a slightly darker gill edge (E).
- **Night mask:** yellow goes darker and greyer and a pale lateral line shows [3b]; another source describes a brownish mid-body patch with a horizontal white band [7]. Blend both: patch #8A7440 at s .30-.75, v -.08 to +.14; band #EDE6CC, .025 SL high along v +.03 (E). It recovers quickly in daylight [7]; fade over 60 s (E).

### Chromis

Iridescent blue-green, no black spot at the pectoral base [8]. Apple-green to light blue [11b]. The colour comes from stacks of thin platelets in skin cells; platelet spacing changes the colour [14].

| Region | Colour (E) |
|---|---|
| Flank base | #7FCFC0; back #5FB99A; belly #CFE9E4 |
| Iridescent layer | facing viewer #6FE0C0, tilting to #58B8F0, fading to grey-silver at grazing |
| Head | two or three thin broken blue lines from snout through eye, #4FA8F0 |
| Fins | clear, faint blue-green tint, blue front edge on pelvic and tail lobes |

- Reflection peak = 2(n1 d1 + n2 d2), with guanine 1.83 and cytoplasm 1.33 [15]. Example: 30 nm platelets with 147 nm gaps peak near 500 nm head-on and 440 nm at 30 deg (C; thicknesses E, not measured for chromis).
- Implement as a **colour ramp on the half-vector angle**, multiplied by a per-scale random tilt of +/-6 deg. Three.js `iridescence` models one thin film, not a stack, and will give pink-orange fringes (E).
- Shift the ramp toward green when calm and toward blue when alarmed, up to 15 nm equivalent (E).

### Surface response under water

Skin next to water barely reflects at its surface: tissue about 1.40 against water 1.333 gives F0 about 0.0006, against 0.028 in air (C from E). **A default "wet" 0.04 specular makes fish look like plastic.** Visible sheen comes from platelets below the surface.

| Parameter (E) | Clown orange | Clown white | Tang | Chromis |
|---|---|---|---|---|
| Relative IOR | 1.05 | 1.05 | 1.05 | 1.05 |
| Roughness | .50 | .60 | .60 | .38 |
| Platelet sheen, colour x strength | gold x .06 | white x .10 | pale yellow x .05 | ramp above x .45 |
| Sheen lobe roughness | .45 | .60 | .55 | .28 |
| Scale normal strength | .35 | .35 | .12 | .45 |
| Body light bleed (wrap) | .15 | .10 | .20 | .10 |
| Fin transmission, root to edge | .15 to .45 | .10 to .30 | .20 to .55 | .45 to .85 |

Fins need light from behind: add `backlight x albedo x transmission`, with rays darker than membrane by 25% (E). Eyes: pupil roughness .05; use a small artistic highlight, since a real cornea in water reflects very little (E). None of these fish should fluoresce in version 1 (E).

## 5. Swimming

### Body wave

Fitted across 44 species [16], x = distance / TL:

`A(x) = 0.05 - 0.13x + 0.28x^2`

| x | 0 | .1 | .23 | .4 | .6 | .8 | .9 | 1 |
|---|---|---|---|---|---|---|---|---|
| A / TL (C) | .050 | .040 | .035 | .043 | .073 | .125 | .160 | .200 |

- Use A as **peak to peak**; sideways offset is A/2. This is inferred: the same paper's median tail amplitude (.18) and Strouhal number (.29) then fit a stride near 0.6 TL, inside the 0.6-0.8 reported for other fish [17]. **Check it by eye before M3.**
- `offset(x,t) = gain x TL x A(x)/2 x sin(2 pi (phase - x/lambda))`
- lambda: 0.95 TL clown and chromis, 1.0 tang (E; medians .93 subcarangiform, 1.14 thunniform [16]).
- Head sway looks wrong on a hovering fish. `gain` must be 0 when the tail is not driving.

### Two gaits

Damselfish use the pectoral fins as their main propulsion [12]. Reef fish as a group include pectoral and body-tail swimmers [18]. Tang cruise is pectoral-led here (E).

| | Clownfish | Tang | Chromis |
|---|---|---|---|
| Idle / cruise / hurry, TL/s (E) | .15 / .6 / 2.5 | .10 / .7 / 2.5 | .2 / 1.0 / 3.5 |
| Escape burst, TL/s (E) | 8 | 8 | 10 |
| Pectoral Hz = a + b x speed (E) | 1.6 + 1.6U, max 5 | 0.9 + 1.0U, max 3 | 2.0 + 1.5U, max 5.5 |
| Pectoral sweep, half angle (E) | 35 deg | 40 deg | 40 deg |
| Left/right phase (E) | **alternating** when slow, in step above 1 TL/s | in step | in step |
| Tail starts at (E) | .8 TL/s, full by 1.8 | 1.2, full by 2.2 | 1.5, full by 2.5 |
| Hover body wag (E) | gain .25 at 1.5 Hz: the clownfish waddle | 0 | 0 |

- Scale check: bluegill sunfish beat pectorals at 1.2-2.1 Hz over 0.3-1.0 TL/s [19]. These fish are set faster because they are smaller (E).
- Tail frequency: `f = 1.6 x U` Hz, U in TL/s (C: Strouhal .29 / amplitude .18), minimum 1.0 Hz when engaged (E). At 3 TL/s this gives 4.8 Hz; Bainbridge's `U = (3f - 4)/4` [17] gives 5.3 Hz.
- **Advance phase by integrating frequency.** `sin(time x frequency)` jumps whenever speed changes.

**Pectoral stroke (E).** Down-forward stroke 45% of the cycle, recovery 55%. Blade twist +/-30 deg, a quarter cycle ahead of sweep. Tips lag the root by 0.12 cycle. Trailing rays lag leading rays by 0.10 cycle.

**Hover (E).** Pectorals scull at half sweep. Tail and soft dorsal ripple at .02 SL, 1 Hz. Body drifts +/-3 mm vertically and +/-2 deg pitch, on slow noise with a 2-5 s period. Local water flow pushes the fish first; it corrects 0.3 s later.

**Glide (E).** After 2-5 strokes: fins fold to 20%, speed decays with a 0.8 s time constant (tang 1.2 s), 0.3-1.2 s long. Tang 40% of cruise time, chromis 25%, clownfish 5%.

**Turns (E).** The head leads and the tail follows 0.10-0.15 s later. The body bends up to 35 deg (tang 20), the inside pectoral brakes flared at 70 deg, the outside one strokes. Bank into turns: 8 deg, tang 12. Rates: cruise 90 deg/s, sharp 300, escape 1500. Slow turns pivot in place.

**Fin display (E).** Dorsal and anal fold to 35% at cruise, rise to 100% when hovering, braking or displaying. A tang extends its fins fully in defence or aggression [3b].

## 6. Behaviour

Tank coordinates: height 0 at the sand, 50 cm at the top. All values E unless cited.

| | Clownfish pair | Tang | Chromis |
|---|---|---|---|
| Home zone | within 15 cm of the torch coral; trips to 35 cm | whole tank, 8-40 cm up, laps round and through the rock | open water above branching coral [8], 25-42 cm up, 40 cm wide |
| Spacing | 4-15 cm apart; male follows female | 15 cm from others | 1.5-2.5 TL, minimum 0.8 TL |
| Time budget, day | 55% in or at the coral, 30% hovering above, 15% trips | 60% cruising, 30% picking at rock, 10% pausing | 65% holding and picking plankton, 30% drifting, 5% dashes |
| Startle | dives into the coral | darts behind rock | bunches, dives to the Acropora |
| Clearance, rock / glass | 1.5 / 3 cm | 3 / 6 cm | 2 / 5 cm |

Sourced basis: dominant clownfish forage no more than several metres from the host and are poor swimmers in the open [3]. Yellow tangs graze algae by day, singly or in loose groups [5][3b]. Chromis form large schools above branching coral, especially *Acropora*, and pick plankton [8].

### Chromis group

- **Shoal, not a drill team.** Holding: headings loosely shared, everyone picking at particles. Travelling: aligned. Alarmed: tight and fast.
- Bigger groups sit closer, and in an attack cohesion and alignment both drop within 100 ms [20]. Published neighbour distances are only in figures, so the numbers here are E.

| Weight (E) | Holding | Travelling | Alarmed |
|---|---|---|---|
| Separation (radius 1.2 TL) | 1.5 | 1.5 | 1.0 |
| Alignment (nearest 4) | .2 | 1.0 | .6 |
| Cohesion (nearest 6) | .5 | .8 | 1.6 |
| Home pull | .6 | .3 | 0 |
| Wander noise | .5 | .2 | .1 |

- Blind cone 60 deg behind. Update steering at 20 Hz, interpolate motion every frame. Reaction delay 50-150 ms per fish; startle spreads outward.
- Each fish keeps its own size, tint (+/-4%), beat rate (+/-10%) and boldness.

### Clownfish and the torch coral

Torch corals are a known substitute host when no anemone is present [21]; *Euphyllia divisa* is another recorded surrogate [1]. The rest is E from that habit, plus night behaviour measured in **related species with anemones**.

| Action | Motion | Length | Share of host time |
|---|---|---|---|
| Hover at edge | waddle, facing out, 1-3 cm above the tips | 5-20 s | 45% |
| Nestle | sink tail-first or side-on until tentacles cover 40-70% of the body, roll 10-25 deg | 4-15 s | 30% |
| Wiggle | body wave gain .5 at 3-4 Hz, almost no travel, pectorals flared | 1-3 s, 2-4 bursts | 10% |
| Pass through | slow push between tentacles, then a 180 deg turn | 2-4 s | 10% |
| Pair greeting | male shivers head to tail at 6-8 Hz for .5-1 s, tilted 20 deg toward female | every 1-3 min | 5% |

- The shiver is a sourced submissive display that starts at the head and moves back [10]; its rate is E.
- Tentacles must react: send 3 capsules per fish (head, middle, tail) to the coral shader. Push aside, spring back over 0.6-1.0 s. The coral stays partly shortened for a minute after heavy contact. Without this the scene will not sell.

### Food

| | Notice | Response |
|---|---|---|
| Chromis | .2-.5 s | first; group breaks up; dash 3 TL/s, brake, snap, pick a new target |
| Clownfish | .4-1.0 s | rises 10-25 cm, grabs, returns to the coral with it; female first |
| Tang | 1-2 s | cruises through, takes sinking pieces, then resumes grazing |

Snap: mouth opens in 60 ms, closes in 90 ms, body lunges .3 TL. One fish claims a particle; the claim expires after 1 s. After 8-15 pieces interest fades over 60 s. Anticipation: fish gather at the feeding corner 2 s after the control is pressed.

### Night

| Fish | Behaviour |
|---|---|
| Clownfish | In the coral all night, **not still**. Infrared film of *A. bicinctus* showed them moving most of the night, wedging and making 180 deg turns in the host [22]. One wedge or turn every 20-60 s, slow fin fanning between (E) |
| Tang | Rests alone in a reef crevice [3b]. Night colours, fins folded, one side near rock, pectoral stroke every 2-4 s (E) |
| Chromis | One fish per gap inside the branching coral. Damselfish including *C. viridis* fan at about **twice** the daytime stroke rate while sheltering at night [23] |

At lights-down, chromis go in first, then the tang, over 2-4 minutes. At lights-up, reverse (E).

### Avoidance

1. Rock and coral: one signed-distance volume at 1 cm cells. Steer along its gradient within 2 TL ahead; treat the surface plus clearance as a hard limit.
2. Glass and surface: planes, soft from 8 cm. Tangs turn parallel to glass, never bounce off it.
3. Other fish: capsules. Small yields to large; the tang yields to a clownfish defending its coral.
4. Clownfish ignore the torch coral's volume but not its skeleton.
5. Test each fish's full swept body, tail included, not its centre.

## 7. Build recipe, Blender 4.5

The code below was run headless in Blender 4.5.13 LTS on this Mac on 2026-12-21. All three bodies and one test tail came out closed, with the depths in section 1. **It has not been rendered or judged by eye.**

Frame: snout at origin, **head +X, up +Z, left +Y**, metres. After glTF export: head +X, up +Y, left -Z.

### Steps

1. Loft the body from section 2 with `body()`. Triangle count: 9,000 before eyes and fins.
2. Head pass on the loft grid, all as displacement along normals: eye socket, lip roll, mouth slit .010 deep, gill-cover step .006 with a crease behind, nostril pit, cheek plane (E). Tang: peduncle groove. Add rings where detail needs them.
3. Build the mouth as a real slit with a dark pocket and a jaw-open shape stored as a morph target.
4. Build each fin with `fin()` from section 3. Sink fin bases .010 SL into the body and blend normals over .015 SL.
5. Eyes: three parts, section 3.
6. **Look at it in plain grey** from the side, front, top and three-quarter view beside a photo. Do not paint until the shape reads. The front view is where fish usually fail.
7. Bake a 2k normal map from a high-resolution copy (scales, rays, gill edge).
8. LODs by re-running with fewer rings: 96x48, 48x24, 24x12. Never decimate; it breaks the swim data.

```python
import bpy, math
import numpy as np
def pchip(x, y, q):                      # monotone cubic: no overshoot between stations
    h, d = np.diff(x), np.diff(y)/np.diff(x)
    m = np.zeros_like(y); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(y)-1):
        if d[i-1]*d[i] > 0:
            a, b = 2*h[i]+h[i-1], h[i]+2*h[i-1]
            m[i] = (a+b)/(a/d[i-1] + b/d[i])
    i = np.clip(np.searchsorted(x, q, side="right")-1, 0, len(h)-1)
    t = (q-x[i])/h[i]
    return ((1+2*t)*(1-t)**2*y[i] + t*(1-t)**2*h[i]*m[i]
            + t*t*(3-2*t)*y[i+1] + t*t*(t-1)*h[i]*m[i+1])

def body(name, stations, SL, TL_over_SL, NS=96, NR=48, power=2.3):
    a = np.array(stations, float)
    s = (1-np.cos(np.linspace(0, math.pi, NS)))/2           # dense at snout and peduncle
    # interpolate in sqrt(s) so the snout is round, not a cone
    q, x = np.sqrt(s), np.sqrt(a[:, 0])
    top, bot, hw = (pchip(x, a[:, k], q) for k in (1, 2, 3))
    th = np.linspace(0, 2*math.pi, NR, endpoint=False)      # 0 = dorsal, pi/2 = left flank
    c, sn = np.cos(th), np.sin(th)
    e = 2/power
    cz, cy = np.sign(c)*abs(c)**e, np.sign(sn)*abs(sn)**e
    V, F, sw = [], [], []
    for i in range(NS):
        for j in range(NR):
            z = (top[i] if cz[j] >= 0 else bot[i])*cz[j]
            V.append((-s[i]*SL, hw[i]*cy[j]*SL, z*SL))       # snout at origin, tail to -X, up +Z
            sw.append((s[i]/TL_over_SL, 0, 0, 0))
    for i in range(NS-1):
        for j in range(NR):
            k = (j+1) % NR
            F.append((i*NR+j, i*NR+k, (i+1)*NR+k, (i+1)*NR+j))
    F += [tuple(reversed(range(NR))), tuple(range((NS-1)*NR, NS*NR))]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update(); me.validate()
    me.shade_smooth()
    at = me.attributes.new("_SWIM", "FLOAT_COLOR", "POINT")
    at.data.foreach_set("color", np.array(sw, np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    return ob
def fin(name, base, tips, SL, fin_id, thick=(.006, .0008), NV=20, sub=4, spines=0, notch=.25):
    """base, tips: (R,3) arrays in SL units, one row per ray, leading ray first.
    Two-sided thin solid; membrane sags between spine tips by `notch` of ray length."""
    base, tips = np.asarray(base, float), np.asarray(tips, float)
    R = len(base); r = np.linspace(0, R-1, (R-1)*sub+1)
    lerp = lambda A: np.stack([np.interp(r, range(R), A[:, k]) for k in range(3)], 1)
    B, T = lerp(base), lerp(tips)
    f = r-np.floor(r)
    sag = np.where(r < spines, notch*np.sin(math.pi*f), .03*np.sin(math.pi*f))
    T = B+(T-B)*(1-sag)[:, None]
    n = np.cross(T[len(r)//2]-B[len(r)//2], B[-1]-B[0]+1e-9); n /= np.linalg.norm(n)
    v = np.linspace(0, 1, NV); C = len(r)
    ray = .55+.45*np.abs(np.cos(math.pi*r))                 # rays stand proud of membrane
    V, sw, hg = [], [], []
    for side in (1, -1):
        for i in range(C):
            for j in range(NV):
                t = .5*(thick[0]*(1-v[j])+thick[1]*v[j])*ray[i]
                p = (B[i]+(T[i]-B[i])*v[j]+side*n*t)*SL
                V.append((-p[0], p[1], p[2]))               # table x runs snout->tail
                sw.append((B[i][0], i/(C-1), v[j], fin_id))
                b = B[i]*SL; hg.append((-b[0], b[2], -b[1], t*2*SL))   # already glTF Y-up
    g = lambda s, i, j: s*C*NV+i*NV+j
    F = []
    for i in range(C-1):
        for j in range(NV-1):
            q = (g(0,i,j), g(0,i+1,j), g(0,i+1,j+1), g(0,i,j+1))
            F += [q, tuple(k+C*NV for k in reversed(q))]
    rim = [(i,0) for i in range(C)]+[(C-1,j) for j in range(1,NV)]+[(i,NV-1) for i in range(C-2,-1,-1)]+[(0,j) for j in range(NV-2,0,-1)]
    for a, b in zip(rim, rim[1:]+rim[:1]): F.append((g(0,*b), g(0,*a), g(1,*a), g(1,*b)))
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update(); me.validate(); me.shade_smooth()
    for nm, d in (("_SWIM", sw), ("_HINGE", hg)):
        me.attributes.new(nm, "FLOAT_COLOR", "POINT").data.foreach_set("color", np.array(d, np.float32).ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    return ob
```

`stations` is a list of `(s, top, bot, hw)`. Example tail for `fin()`: 17 bases from v +.09 to -.08 at s 1.0, tips on an arc `(1 + .20 cos a, 0, .24 sin a)`, a from +.62 to -.62. For other fins run `bmesh.ops.recalc_face_normals`, since winding depends on ray order.

### UVs and textures

One 2048 x 2048 set per species; the pair and the seven share it, with tint and scale per fish.

| Strip (V) | Content |
|---|---|
| 0-.36 | left flank, U = s, V = arc length around the ring |
| .36-.72 | right flank, same layout, so the sides can differ |
| .72-1 | fins, U = across rays, V = along ray; eye and mouth in one corner |

At 2k a clownfish has about 0.03 mm per texel along the body (C). Seams run along the back and belly, hidden by fins.

| Map | Channels |
|---|---|
| Albedo, sRGB | RGB; alpha = fin coverage for ragged edges only |
| Normal | tangent space |
| Data, linear | R roughness, G fin transmission, B platelet sheen, A night mask (tang) or per-scale random tilt (chromis) |

Paint with numpy arrays, vectorised, and write through `image.pixels.foreach_set`. For every texel compute `(s, v)` first, then:

1. Base gradient by height: belly, flank, back.
2. Bars: interpolate front(v) and rear(v) from section 4; signed distance = `max(front - s, s - rear)`; domain-warp by .004 SL noise; smoothstep to white, then a black line where distance is 0 to line width.
3. Scales: offset rows (hex grid), pitch from section 1, each scale a rounded fan opening to the tail. Shrink to 50% on head and peduncle; none on lips or eye ring. Drives normal, +/-3% value, random tilt.
4. Lateral line: arc .06 SL under the back profile, one pore per scale.
5. Fins: ray lines from `u`, branches at 55% and 80%, membrane mottling, edge bands by distance to the fin edge.
6. Variation: two noise scales, 3% and 20% of SL, value +/-5%, hue +/-2 deg.
7. Pad islands by 16 px. Carry bar colour and edge into the dorsal fin so the middle bar lines up across the join.

Export: `export_attributes=True`, `export_vertex_color='NONE'`, `export_morph=True`, GLB.

## 8. Runtime data

### Per vertex

| Attribute | x | y | z | w |
|---|---|---|---|---|
| `_SWIM` vec4 | body coordinate, 0 snout to 1 at tail tip | across rays, 0 leading to 1 trailing | along ray, 0 root to 1 tip | part id |
| `_HINGE` vec4 | ray root x | ray root y | ray root z | local thickness, m |

Part ids: 0 body, 1 tail, 2 dorsal, 3 anal, 4 left pectoral, 5 right pectoral, 6 left pelvic, 7 right pelvic, 8 left eye, 9 right eye.

**`_SWIM.x` must be / TL on every part.** `body()` already divides by TL/SL; `fin()` as written stores s / SL at the ray root, so divide it by TL/SL too. Tail vertices use `(1 + (TL/SL - 1) x z) / (TL/SL)`.

Checked or read from source:

- Attribute names need the leading underscore to export [24]. Three.js lowercases them: read `_swim` and `_hinge` (`GLTFLoader.js` in the installed 0.187.0).
- Exporter does **not** rotate custom vec4 data to Y-up. `fin()` writes `_HINGE` already converted.
- Without `export_vertex_color='NONE'` the exporter also writes these as `COLOR_0`/`COLOR_1`, which Three.js may then use as vertex colour.
- WebGPU defaults allow 8 vertex buffers and 16 attributes [25]. Position, normal, UV, tangent, swim and hinge use 6. Keep per-fish data in a storage buffer.
- Every primitive in a merged mesh needs both attributes; fill body `_HINGE` with its axis point.

### Per fish

| Data | Fields |
|---|---|
| Transform | position, rotation, scale |
| Swim | tail phase, tail gain, pectoral phase L, pectoral phase R |
| Pose | bend yaw, bend pitch, fin spread, pectoral flare |
| State | mouth open, eye yaw, eye pitch, night blend |
| Look | tint, hue shift, iridescence shift, random seed |

Phases are integrated on the CPU. Keep last frame's copy for motion vectors if temporal anti-aliasing is used.

### Vertex order

```
1. fin local (id > 0): fold ray toward the trailing side by (1 - spread);
   pectorals: rotate about the hinge line by sweep(phase - .12 z - .10 y), then twist;
   others: ripple = z^2 * .02 SL * sin(2 pi (t*1Hz - y))
2. X = _swim.x;  side = gain * TL * A(X)/2 * sin(2 pi (tailPhase - X/lambda))
3. turn bend: side += bendYaw   * TL * smoothstep(.2, 1, X) * X * .5
              up   += bendPitch * TL * the same curve
4. angle = atan(d side / d x);  rotate the cross-section about the up axis by angle
   place = spine(X) + rotated offset          // not a plain sideways shift: that thins the fish
5. rotate normal and tangent by the same angle, plus the fin rotation
6. instance transform
```

- Tail bends extra: phase lag .08 at the fin edge, and upper and lower edges lead the centre by .03 (E).
- Use the same vertex code in shadow, depth and velocity passes, or shadows will detach.
- Bounds: grow each fish's culling sphere by 25%.

### Acceptance checks

1. Grey turntable beside a photo, four views.
2. Swim test at 0, .3, 1, 3 TL/s and a ramp through all of them: no phase jump, no foot-sliding feel, tail stride near 0.6 TL.
3. Volume change while bending under 3%.
4. Clownfish nestling: tentacles part, no fish through the skeleton.
5. Ten minutes unattended: no fish stuck, in the rock or out of the water.

## 9. Open points

1. Beat rates, spacing and speeds are estimates. Tune against video that the owner likes; frame-counting one clip per species would replace most `E` values in section 5.
2. Each outline came from one photo, sampled as numbers rather than viewed at full size. Tilt and folded fins affect them. Check in step 6.
3. Tang depth uses the slim end of the sourced range because the photo outline with fins (.71 SL) leaves no room for more. If it looks thin, go to .60.
4. Body widths are the weakest shape data. A front-view photo of each fish should be on the reference board.
5. A clownfish pair may not host in the torch coral in life. Version 1 scripts it.

## Sources

Page-reading was partly by automated summary; spot-check any number before relying on it for more than art.

1. https://en.wikipedia.org/wiki/Ocellaris_clownfish
2. https://www.fishbase.se/physiology/Amphiprion_ocellaris
3. https://animaldiversity.org/accounts/Amphiprion_ocellaris ; 3b. https://animaldiversity.org/accounts/Zebrasoma_flavescens
5. https://fishbase.se/summary/6018
6. https://ciesm.org/atlas_preview/Zebrasomaflavescens.php
7. https://en.wikipedia.org/wiki/Yellow_tang
8. https://fishesofaustralia.net.au/Home/species/329
9. https://en.wikipedia.org/wiki/Chromis_viridis (search extract)
10. https://pmc.ncbi.nlm.nih.gov/articles/PMC3492317 (search extract; *A. frenatus* sizes, head shaking)
11. https://fishesofaustralia.net.au/home/genus/338 (search extract) ; 11b. as 9
12. https://pmc.ncbi.nlm.nih.gov/articles/PMC9428928/
13. https://pmc.ncbi.nlm.nih.gov/articles/PMC6483885
14. https://academic.oup.com/cz/article/62/3/237/2897749 (search extract, citing Fujii et al. 1989)
15. https://weizmann.ac.il/molgen/gur/sites/molgen.gur/files/2024-10/Gur%20et%20al%202015B.pdf (search extract)
16. https://pmc.ncbi.nlm.nih.gov/articles/PMC8670443/
17. https://www.nature.com/articles/255725a0.pdf and https://arxiv.org/pdf/2507.11665 (search extracts: stride; Bainbridge equation)
18. https://researchportalplus.anu.edu.au/en/publications/swimming-speed-performance-in-coral-reef-fishes-field-validations/ (search extract)
19. https://sites.harvard.edu/glauder/files/2022/03/Gibb.et_.alPect.fin1994.pdf (search extract)
20. https://www.frontiersin.org/articles/10.3389/frish.2023.1294259/full
21. https://www.fishkeeper.co.uk/fish/marine/hard-corals-lps/torch-coral (search extract)
22. https://www.nationalgeographic.com/science/article/clownfish-help-their-anemones-to-breathe-at-night
23. https://cob.silverchair.com/jeb/article-split/220/10/1803/17769/Mutualistic-damselfish-induce-higher (search extract)
24. https://lists.blender.org/pipermail/bf-extensions-cvs/2023-January/011287.html (search extract; confirmed by the test export)
25. https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedLimits

Photos sampled for `P` (Wikimedia Commons; proportions only, nothing copied into the project):

- "Clownfisch (Amphiprion ocellaris).jpg", Raimond Spekking, CC BY-SA 4.0
- "Zebrasoma flavescens Luc Viatour.jpg", Luc Viatour, CC BY-SA 3.0
- "Hal - Chromis viridis - 1.jpg", Emőke Dénes, CC BY-SA 4.0
