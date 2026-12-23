// The one place that says shader nodes are untyped, and why.
//
// Shaders are written in TSL, three.js's shading language, where every expression is a node. The
// published types for it leave out much of what is used here: typed arguments of `Fn`, loops with
// options, swizzles such as `.xz` after most operations. So a shader expression is a `ShaderNode`,
// which TypeScript does not check. The shader compiler does, when the page starts.
import { Fn as TypedFn, Loop as TypedLoop, select as typedSelect } from 'three/tsl';

/** Any shader expression. */
export type ShaderNode = any;

/** A function that runs inside a shader. */
export const Fn = TypedFn as ShaderNode;
/** A loop inside a shader. */
export const Loop = TypedLoop as ShaderNode;
/** One of two values, chosen inside a shader. */
export const select = typedSelect as ShaderNode;
