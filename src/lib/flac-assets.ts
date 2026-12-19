import scriptUrl from "libflacjs/dist/libflac.min.wasm.js?url";
import wasmUrl from "libflacjs/dist/libflac.min.wasm.wasm?url";

/** Emitted asset URLs. Resolved from the module that imports them, including the encoder worker. */
export const flacScriptUrl = scriptUrl;
export const flacWasmUrl = wasmUrl;
