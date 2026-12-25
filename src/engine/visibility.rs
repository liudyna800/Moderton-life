// One call per camera change. JS reserves new wasm pages beyond the linker heap.
// Layout in f64: six planes, then N [min xyz, max xyz]. Output: N u32 indices.
#[no_mangle]
pub unsafe extern "C" fn visible(ptr: *const f64, n: usize, x: f64, z: f64, radius2: f64) -> usize {
    let planes = core::slice::from_raw_parts(ptr, 24);
    let boxes = core::slice::from_raw_parts(ptr.add(24), n * 6);
    let out = ptr.add(24 + n * 6) as *mut u32;
    let mut count = 0;
    'next: for (id, b) in boxes.chunks_exact(6).enumerate() {
        let dx = (b[0] - x).max(x - b[3]).max(0.);
        let dz = (b[2] - z).max(z - b[5]).max(0.);
        if dx * dx + dz * dz > radius2 { continue; }
        for p in planes.chunks_exact(4) {
            let mut d = 0.;
            for k in 0..3 {
                d += p[k] * b[if p[k] > 0. { k + 3 } else { k }];
            }
            if !(d + p[3] >= 0.) { continue 'next; }
        }
        out.add(count).write(id as u32);
        count += 1;
    }
    count
}
