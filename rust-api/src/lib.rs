// Adhi Mail Rust WebAssembly API Core
// Compiled to wasm32-unknown-unknown and executed inside Cloudflare Workers

pub mod crypto;
pub mod dev_parser;
pub mod rbac;
pub mod router;

use alloc::boxed::Box;
use core::slice;
use core::str;

extern crate alloc;

#[no_mangle]
pub extern "C" fn rust_alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return core::ptr::null_mut();
    }
    let boxed: Box<[u8]> = vec![0u8; len].into_boxed_slice();
    Box::into_raw(boxed) as *mut u8
}

#[no_mangle]
pub unsafe extern "C" fn rust_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() && len > 0 {
        let slice_ptr = core::ptr::slice_from_raw_parts_mut(ptr, len);
        drop(Box::from_raw(slice_ptr));
    }
}

fn pack_str(s: String) -> u64 {
    let boxed: Box<[u8]> = s.into_bytes().into_boxed_slice();
    let len = boxed.len() as u64;
    let ptr = Box::into_raw(boxed) as *mut u8 as u64;
    (ptr << 32) | len
}

unsafe fn read_str<'a>(ptr: *const u8, len: usize) -> &'a str {
    if ptr.is_null() || len == 0 {
        return "";
    }
    let slice = slice::from_raw_parts(ptr, len);
    str::from_utf8(slice).unwrap_or("")
}

#[no_mangle]
pub extern "C" fn rust_api_health() -> u64 {
    pack_str("{\"status\":\"ok\",\"version\":\"1.0.0\",\"runtime\":\"rust-wasm\"}".to_string())
}

#[no_mangle]
pub unsafe extern "C" fn rust_api_config(domains_ptr: *const u8, domains_len: usize) -> u64 {
    let domains = read_str(domains_ptr, domains_len);
    pack_str(router::build_config_json(domains))
}

#[no_mangle]
pub unsafe extern "C" fn rust_route_dispatch(
    method_ptr: *const u8,
    method_len: usize,
    path_ptr: *const u8,
    path_len: usize,
) -> u64 {
    let method = read_str(method_ptr, method_len);
    let path = read_str(path_ptr, path_len);
    let target = router::match_route(method, path);
    pack_str(format!("{{\"target\":\"{}\",\"runtime\":\"rust-wasm\"}}", target))
}

#[no_mangle]
pub unsafe extern "C" fn rust_authorize(
    role_ptr: *const u8,
    role_len: usize,
    status_ptr: *const u8,
    status_len: usize,
    is_owner: u32,
    action_ptr: *const u8,
    action_len: usize,
    mb_perm_ptr: *const u8,
    mb_perm_len: usize,
    target_uid_ptr: *const u8,
    target_uid_len: usize,
    scopes_ptr: *const u8,
    scopes_len: usize,
) -> u64 {
    let role = read_str(role_ptr, role_len);
    let status = read_str(status_ptr, status_len);
    let action = read_str(action_ptr, action_len);
    let mb_perm = read_str(mb_perm_ptr, mb_perm_len);
    let target_uid = read_str(target_uid_ptr, target_uid_len);
    let scopes = read_str(scopes_ptr, scopes_len);

    let verdict = rbac::authorize(role, status, is_owner != 0, action, mb_perm, target_uid, scopes);
    pack_str(format!(
        "{{\"allowed\":{},\"reason\":\"{}\"}}",
        verdict.allowed,
        router::json_escape(verdict.reason)
    ))
}

#[no_mangle]
pub unsafe extern "C" fn rust_parse_dev(
    subj_ptr: *const u8,
    subj_len: usize,
    from_ptr: *const u8,
    from_len: usize,
    body_ptr: *const u8,
    body_len: usize,
) -> u64 {
    let subj = read_str(subj_ptr, subj_len);
    let from = read_str(from_ptr, from_len);
    let body = read_str(body_ptr, body_len);
    pack_str(dev_parser::parse_dev_notification_json(subj, from, body))
}

#[no_mangle]
pub unsafe extern "C" fn rust_sha256_hex(ptr: *const u8, len: usize) -> u64 {
    let slice = if ptr.is_null() || len == 0 {
        &[]
    } else {
        slice::from_raw_parts(ptr, len)
    };
    pack_str(crypto::sha256_hex(slice))
}

#[no_mangle]
pub unsafe extern "C" fn rust_constant_time_eq(
    a_ptr: *const u8,
    a_len: usize,
    b_ptr: *const u8,
    b_len: usize,
) -> u32 {
    let a = if a_ptr.is_null() || a_len == 0 { &[] } else { slice::from_raw_parts(a_ptr, a_len) };
    let b = if b_ptr.is_null() || b_len == 0 { &[] } else { slice::from_raw_parts(b_ptr, b_len) };
    if crypto::constant_time_eq(a, b) { 1 } else { 0 }
}
