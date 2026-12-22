// foot of the two rooted branching corals: shade carried by the detail map, light ends meeting
const S = 'vec3(0.65, 0.49, 0.355).mul(d.add(0.47).mul(2.45).clamp(0.05, 1.05))', P = 'vec3(0.32, 0.106, 0.176).mul(float(0.47).sub(d).mul(2.6).clamp(0.05, 1.05))';
export const edits = [
 ['crust = mix(vec3(0.2, 0.17, 0.13), vec3(0.2, 0.075, 0.12), smoothstep(-0.05, 0.1, d))', `rooted = name === "seriatopora" || name === "pavona", crust = rooted ? mix(${S}, ${P}, smoothstep(-0.04, 0.1, d)) : mix(vec3(0.2, 0.17, 0.13), vec3(0.2, 0.075, 0.12), smoothstep(-0.05, 0.1, d)), wine = name === "mussa" ? smoothstep(0.0, -0.46, d).mul(0.85) : float(0)`],
 ['mix(mix(mix(c(skin.body), c(skin.valley), pit), c(skin.edge), tip), crust, foot).mul(blotch).mul(hollow)', 'mix(mix(mix(mix(c(skin.body), vec3(0.15, 0.012, 0.016), wine), c(skin.valley), pit), c(skin.edge), tip.mul(wine.oneMinus())).mul(blotch), rooted ? crust : crust.mul(blotch), foot).mul(hollow)'],
 ['tissue: mix(c(skin.tissue), c(skin.edge), tip).mul(foot.oneMinus()).mul(hollow)', 'tissue: mix(mix(c(skin.tissue), vec3(0.22, 0.022, 0.024), wine), c(skin.edge), tip.mul(wine.oneMinus())).mul(foot.oneMinus()).mul(hollow)'],
];
