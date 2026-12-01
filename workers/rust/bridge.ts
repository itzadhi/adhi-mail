// Bridge to compiled Rust WebAssembly API core (rust-api -> adhi_mail_api.wasm)
import wasmModule from "./adhi_mail_api.wasm";

interface RustExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  rust_alloc: (len: number) => number;
  rust_free: (ptr: number, len: number) => void;
  rust_api_health: () => bigint;
  rust_api_config: (domainsPtr: number, domainsLen: number) => bigint;
  rust_route_dispatch: (methodPtr: number, methodLen: number, pathPtr: number, pathLen: number) => bigint;
  rust_authorize: (
    rolePtr: number,
    roleLen: number,
    statusPtr: number,
    statusLen: number,
    isOwner: number,
    actionPtr: number,
    actionLen: number,
    mbPermPtr: number,
    mbPermLen: number,
    targetUidPtr: number,
    targetUidLen: number,
    scopesPtr: number,
    scopesLen: number
  ) => bigint;
  rust_parse_dev: (
    subjPtr: number,
    subjLen: number,
    fromPtr: number,
    fromLen: number,
    bodyPtr: number,
    bodyLen: number
  ) => bigint;
  rust_sha256_hex: (ptr: number, len: number) => bigint;
  rust_constant_time_eq: (aPtr: number, aLen: number, bPtr: number, bLen: number) => number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let instance: WebAssembly.Instance | null = null;

function getExports(): RustExports {
  if (!instance) {
    instance = new WebAssembly.Instance(wasmModule, {});
  }
  return instance.exports as RustExports;
}

function writeUtf8(exports: RustExports, value: string): [number, number] {
  const bytes = encoder.encode(value);
  if (bytes.length === 0) return [0, 0];
  const ptr = exports.rust_alloc(bytes.length);
  new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
  return [ptr, bytes.length];
}

function unpackString(exports: RustExports, packed: bigint): string {
  const ptr = Number((packed >> 32n) & 0xffffffffn);
  const len = Number(packed & 0xffffffffn);
  if (ptr === 0 || len === 0) return "";
  const slice = new Uint8Array(exports.memory.buffer, ptr, len);
  const text = decoder.decode(slice);
  exports.rust_free(ptr, len);
  return text;
}

export function rustHealth(): { status: string; version: string; runtime: string } {
  const exports = getExports();
  const raw = unpackString(exports, exports.rust_api_health());
  return JSON.parse(raw);
}

export function rustConfig(domainsCsv: string): {
  domains: string[];
  emailAddresses: string[];
  runtime: string;
} {
  const exports = getExports();
  const [dPtr, dLen] = writeUtf8(exports, domainsCsv);
  try {
    const raw = unpackString(exports, exports.rust_api_config(dPtr, dLen));
    return JSON.parse(raw);
  } finally {
    if (dPtr) exports.rust_free(dPtr, dLen);
  }
}

export function rustRouteDispatch(method: string, path: string): { target: string; runtime: string } {
  const exports = getExports();
  const [mPtr, mLen] = writeUtf8(exports, method);
  const [pPtr, pLen] = writeUtf8(exports, path);
  try {
    const raw = unpackString(exports, exports.rust_route_dispatch(mPtr, mLen, pPtr, pLen));
    return JSON.parse(raw);
  } finally {
    if (mPtr) exports.rust_free(mPtr, mLen);
    if (pPtr) exports.rust_free(pPtr, pLen);
  }
}

export function rustAuthorize(params: {
  role: string;
  status: string;
  isOwner: boolean;
  action: string;
  mailboxPerm?: string;
  targetUserId?: string;
  scopes?: string[];
}): { allowed: boolean; reason: string } {
  const exports = getExports();
  const [rPtr, rLen] = writeUtf8(exports, params.role);
  const [sPtr, sLen] = writeUtf8(exports, params.status);
  const [aPtr, aLen] = writeUtf8(exports, params.action);
  const [mPtr, mLen] = writeUtf8(exports, params.mailboxPerm || "");
  const [tPtr, tLen] = writeUtf8(exports, params.targetUserId || "");
  const [scPtr, scLen] = writeUtf8(exports, (params.scopes || []).join(","));

  try {
    const raw = unpackString(
      exports,
      exports.rust_authorize(
        rPtr,
        rLen,
        sPtr,
        sLen,
        params.isOwner ? 1 : 0,
        aPtr,
        aLen,
        mPtr,
        mLen,
        tPtr,
        tLen,
        scPtr,
        scLen
      )
    );
    return JSON.parse(raw);
  } finally {
    if (rPtr) exports.rust_free(rPtr, rLen);
    if (sPtr) exports.rust_free(sPtr, sLen);
    if (aPtr) exports.rust_free(aPtr, aLen);
    if (mPtr) exports.rust_free(mPtr, mLen);
    if (tPtr) exports.rust_free(tPtr, tLen);
    if (scPtr) exports.rust_free(scPtr, scLen);
  }
}

export function rustParseDev(subject: string, from: string, body: string): {
  provider: string | null;
  status: string | null;
  otpCode: string | null;
} {
  const exports = getExports();
  const [sPtr, sLen] = writeUtf8(exports, subject);
  const [fPtr, fLen] = writeUtf8(exports, from);
  const [bPtr, bLen] = writeUtf8(exports, body);
  try {
    const raw = unpackString(exports, exports.rust_parse_dev(sPtr, sLen, fPtr, fLen, bPtr, bLen));
    return JSON.parse(raw);
  } finally {
    if (sPtr) exports.rust_free(sPtr, sLen);
    if (fPtr) exports.rust_free(fPtr, fLen);
    if (bPtr) exports.rust_free(bPtr, bLen);
  }
}

export function rustSha256Hex(value: string): string {
  const exports = getExports();
  const [ptr, len] = writeUtf8(exports, value);
  try {
    return unpackString(exports, exports.rust_sha256_hex(ptr, len));
  } finally {
    if (ptr) exports.rust_free(ptr, len);
  }
}

export function rustConstantTimeEq(a: string, b: string): boolean {
  const exports = getExports();
  const [aPtr, aLen] = writeUtf8(exports, a);
  const [bPtr, bLen] = writeUtf8(exports, b);
  try {
    return exports.rust_constant_time_eq(aPtr, aLen, bPtr, bLen) === 1;
  } finally {
    if (aPtr) exports.rust_free(aPtr, aLen);
    if (bPtr) exports.rust_free(bPtr, bLen);
  }
}
