;; Rebuild from repository root:
;; npx --package=wabt@1.0.39 wat2wasm src/render/PageIndices.wat -o src/render/PageIndices.wasm
;; Each span holds [first element, virtual page base, local pattern offset].
;; Source and destination range checks are performed by the caller. All
;; buffers belong to this level. Addresses are bytes unless noted below.
(module
 (import "env" "memory" (memory 1))
 (func (export "expand") (param $spans i32) (param $hi i32) (param $data i32)
       (param $dest i32) (param $start i32) (param $end i32)
   (local $lo i32) (local $mid i32) (local $next i32) (local $src i32)
   (local $remaining i32) (local $base i32) (local $indices v128) (local $bias v128)
   ;; Find the span containing the first selected element.
   (block $found
     (loop $find
       (br_if $found (i32.le_u (i32.sub (local.get $hi) (local.get $lo)) (i32.const 1)))
       (local.set $mid (i32.shr_u (i32.add (local.get $lo) (local.get $hi)) (i32.const 1)))
       (if (i32.le_u (i32.load (i32.add (local.get $spans) (i32.mul (local.get $mid) (i32.const 12)))) (local.get $start))
         (then (local.set $lo (local.get $mid)))
         (else (local.set $hi (local.get $mid))))
       (br $find)))
   (local.set $spans (i32.add (local.get $spans) (i32.mul (local.get $lo) (i32.const 12))))
   (block $done
     (loop $span
       (br_if $done (i32.ge_u (local.get $start) (local.get $end)))
       (local.set $base (i32.load offset=4 (local.get $spans)))
       (local.set $src (i32.add (i32.add (local.get $data) (i32.load offset=8 (local.get $spans)))
           (i32.sub (local.get $start) (i32.load (local.get $spans)))))
       (local.set $spans (i32.add (local.get $spans) (i32.const 12)))
       (local.set $next (i32.load (local.get $spans)))
       (if (i32.gt_u (local.get $next) (local.get $end)) (then (local.set $next (local.get $end))))
       (local.set $remaining (i32.sub (local.get $next) (local.get $start)))
       (local.set $start (local.get $next))
       ;; Widen eight unsigned bytes and add the part's base to each.
       (local.set $bias (i32x4.splat (local.get $base)))
       (block $tail
         (loop $eight
           (br_if $tail (i32.lt_u (local.get $remaining) (i32.const 8)))
           (local.set $indices (v128.load8x8_u align=1 (local.get $src)))
           (v128.store align=4 (local.get $dest)
             (i32x4.add (local.get $bias) (i32x4.extend_low_i16x8_u (local.get $indices))))
           (v128.store offset=16 align=4 (local.get $dest)
             (i32x4.add (local.get $bias) (i32x4.extend_high_i16x8_u (local.get $indices))))
           (local.set $src (i32.add (local.get $src) (i32.const 8)))
           (local.set $dest (i32.add (local.get $dest) (i32.const 32)))
           (local.set $remaining (i32.sub (local.get $remaining) (i32.const 8)))
           (br $eight)))
       (loop $single
         (br_if $span (i32.eqz (local.get $remaining)))
         (i32.store (local.get $dest) (i32.add (local.get $base) (i32.load8_u (local.get $src))))
         (local.set $src (i32.add (local.get $src) (i32.const 1)))
         (local.set $dest (i32.add (local.get $dest) (i32.const 4)))
         (local.set $remaining (i32.sub (local.get $remaining) (i32.const 1)))
         (br $single))
     )
   )
 )
)
