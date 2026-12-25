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

// Startup mesh indexing. A private instance reuses one allocation for every mesh.
// Compact vertices in place: the write cursor never passes the read cursor.
// Layout in u32 words: 10*n vertex data, n indices, slots hash entries.
#[no_mangle]
pub unsafe extern "C" fn index_mesh(ptr: *mut u32, n: usize, slots: usize) -> usize {
    let vertices = core::slice::from_raw_parts_mut(ptr.cast::<[u32; 10]>(), n);
    let ids = core::slice::from_raw_parts_mut(ptr.add(n * 10), n);
    let table = core::slice::from_raw_parts_mut(ptr.add(n * 11), slots);
    table.fill(0);
    let mut used = 0;
    for i in 0..n {
        let v = vertices[i];
        let hash = v.iter().fold(2166136261u32, |h, w| (h ^ w).wrapping_mul(16777619));
        let mut slot = ((hash ^ (hash >> 16)) as usize) & (slots - 1);
        ids[i] = loop {
            let entry = table[slot] as usize;
            if entry == 0 {
                vertices[used] = v;
                used += 1;
                table[slot] = used as u32;
                break (used - 1) as u32;
            }
            if vertices[entry - 1] == v { break (entry - 1) as u32; }
            slot = (slot + 1) & (slots - 1);
        };
    }
    used
}

// Reuse input space for positions. The dictionary follows ids and hash slots.
#[no_mangle]
pub unsafe extern "C" fn pack_house(ptr: *mut u32, n: usize, slots: usize) -> usize {
    let ids = core::slice::from_raw_parts_mut(ptr.add(n * 10).cast::<u16>(), n);
    let table = core::slice::from_raw_parts_mut(ptr.add(n * 11), slots);
    let dict = ptr.add(n * 11 + slots).cast::<[u32; 7]>();
    table.fill(0);
    let mut used = 0;
    for i in 0..n {
        let src = ptr.add(i * 10);
        let v = src.add(3).cast::<[u32; 7]>().read();
        core::ptr::copy(src, ptr.add(i * 3), 3);
        let h = v.iter().fold(2166136261u32, |h, w| (h ^ w).wrapping_mul(16777619));
        let mut slot = ((h ^ (h >> 16)) as usize) & (slots - 1);
        ids[i] = loop {
            let entry = table[slot] as usize;
            if entry == 0 {
                if used == 65536 { return 0; }
                dict.add(used).write(v);
                used += 1;
                table[slot] = used as u32;
                break (used - 1) as u16;
            }
            if dict.add(entry - 1).read() == v { break (entry - 1) as u16; }
            slot = (slot + 1) & (slots - 1);
        };
    }
    used
}
