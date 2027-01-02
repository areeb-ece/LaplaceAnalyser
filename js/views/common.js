// Small things several figures need.
import { evalSignal } from "../lib/analyse.js";

export const hasPoles = (model) => (model.delayed ? model.allPoles : model.poles).length > 0;
/** What counts as zero for a signal this large, when its value is printed. */
export const zeroOf = (size) => 1e-12 * Math.min(1, size);
export const valueAt = (state) => evalSignal(state.model, state.time.t);
