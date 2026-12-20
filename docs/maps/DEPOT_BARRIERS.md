# Depot spawn screens

[Depot field walk](DEPOT_FIELD.md) · [Cast profiles](../../src/world/DepotBarrier.js) · [Services and finishes](../../src/world/DepotApproaches.js) · [Tests](../../tools/qa/depot_barriers.test.mjs)

## Checklist

- [x] Walk the east return in the existing spawn and transfer-bay frames. Compare with the west canopy and the field side.
- [x] Match a plausible cast profile to the original cover and check the scale against photographs.
- [x] Check seams, tie positions, water runoff, chamfer texture coordinates and electrical support at both offsets.
- [x] Preserve the navigation boxes, original openings, minimap, collision, random placement sequence and existing material batches.
- [x] Compare six isolated camera views, including the foot, top and electrical terminal at full pixel size.
- [x] Exercise the production builders and all eight finish, daylight and contact shader key combinations.
- [ ] Review both routes in the live scene with the new contact and daylight data. Recheck the top edge, the eastern junction box and the toe beside the first gate from a moving viewpoint.

## What made the old line read incorrectly

In the east spawn view the upper edge carried a projecting ledge with a dark rectangle every 1.5 m. Each rectangle was the end of a 340 × 120 × 80 mm solid through a 300 mm wall. There was nowhere to engage it. The original 80 mm coping also created an unbroken dark stripe and projected 60 mm above the cover. Long alternating yellow and grey panels exaggerated the spacing.

The west approach is a useful check on purpose. A driver comes through a gap beside a container, under an open roof, into a working lane. The lane needs lighting. The exposed field face only needs the casting, its joints and rain tracks. The returning walls beside the canopy are a different construction and retain their own caps.

### Photographic evidence

- The [working storage bay at FP McCann](https://fpmccann.co.uk/wp-content/uploads/2020/08/T-walls-main-image-1.jpg) shows two dark mounting or handling recesses near the head, much paler marks below and a flush top. The [manufacturer's illustration](https://fpmccann.co.uk/wp-content/uploads/2020/08/FP-McCann-Walling-T-Wall2.jpg) shows three paired rows. Their [commercial units](https://fpmccann.co.uk/portfolio-items/t-walls/) are 1 m wide and 2–4 m tall. The game keeps its own 1.5 m width.
- [U.S. Navy photograph at Camp Bastion](https://upload.wikimedia.org/wikipedia/commons/e/e9/Flickr_-_Official_U.S._Navy_Imagery_-_SECNAV_examines_damage_to_Camp_Bastion%2C_Afghanistan..jpg) shows how a broad shoulder falls away from the face. Close vertical seams survive in the unbroken parts of the line.
- The smaller units at Camp Liberty show both [clipped toes and stained bases](https://upload.wikimedia.org/wikipedia/commons/0/06/A_T-wall_painted_with_various_military_signs_is_seen_at_Camp_Liberty%2C_Iraq%2C_July_7%2C_2011_110707-A-HR697-020.jpg) and [paired exposed loops](https://upload.wikimedia.org/wikipedia/commons/3/3a/A_T-wall_painted_with_a_Cadini_Club_is_seen_at_Camp_Liberty%2C_Iraq%2C_July_7%2C_2011_110707-A-HR697-259.jpg). The working yard reference guided this installation. No loops, commemorative markings or photo pixels were carried over.

## Dimensions and fit

| Feature | In-game choice | Reason |
|---|---|---|
| Screen | 74 units, each 1.5 m long, 300 mm thick, protected height 3.4 m | Preserve alternating 50 mm offsets, all seven openings and the turning space behind them. |
| Stem | 10 mm eased ends and a 9 mm crown above the 3.4 m edge | Keep a flat surface to the top of the weather marks. Allow grazing light to pick out individual casts. |
| Ties and sockets | 21 mm impressions at 1.080 and 2.136 m. A darker 40 mm pair at 3.192 m. All are 502 mm either side of center | Match the old formwork positions through both faces. Filter the marks as they fall below a pixel. These shallow marks have no openings through the cover. |
| Foot | 1 m wide at the base, 500 mm high at the stem. A 13 mm fall to a 16 mm toe chamfer | Show where water can drain while retaining the original box hull. The clearance between visible profile and the collision surface reaches 29 mm at the extreme lip. |
| Electrical feed | Two 25 mm pipes, 9 mm minimum space behind the collars on the proudest panel | Each terminal, clip and light mounts to the actual face. The box at the east turn now begins at z = 10.530 m, 30 mm in from the free edge. Its previous face lay directly on the concrete end and extended 33 mm inside it. |
| Ground contact | Ten short shadow strips over bare ground, road or yard deck | Keep the shadow off the gate openings. The old 12 mm height put it below the 20 mm road and 28 mm yard. |

The work-side leak was wide enough to run 28 mm past the free edge. The adjusted 1.22 m sheet stops 31 mm short of the panel end. The rust sheet sits 3 mm off its supporting face. The two materials keep their existing world-space stains. One projection direction per mould face avoids a change of texture axes across a tiny bevel.

## Finish checks

At 0.86 saturation, the scans' linear means after tint and the old cast correction convert to roughly **116/112/107** and **113/106/90** in sRGB. The difference in blue made the alternating pattern visible even without direct sunlight. Correcting colour alone left a second clue. The gap between the 10th and 90th percentiles of encoded luminance was roughly 8 codes on the smoother scan and 30 on the other. The final stem uses the same form-finished scan on each panel, offset in UV space with a small variation per pour. The rougher aggregate remains on the foot. Vertical surfaces now receive the same lower-edge treatment down to the ground, removing a bright line in the first 12 mm above the east slab.

The isolated study used the original scans, normal maps, decals, panel geometry and local shader hook under a fixed dry sky. Asphalt stood in for the larger yard and the study omitted the contact atlas, full weather noise, dynamic props and camera effects. Measurements below cover the wall and its attachments. They do not establish whole-map FPS.

| Check | Result |
|---|---|
| Blockers, navigation inputs and minimap | All 148 box placements and dimensions, navigation vertex arrays, 74 panel positions, minimap shapes and final random seed matched the old fixture. |
| Front-face and oblique rays | 9,472 face samples and 26,000 seam samples from both directions, no holes. Maximum sampled loss at the eased vertical edges was 9.91 mm. |
| Weather decals | 408 corners checked in a seeded isolated run. 100 outside the available face before, zero after. |
| Triangle budget | 14,540 to 14,222 for the isolated assembly. Additional bevels and split contact strips cost 2,364 triangles. Moving the tie dots to the finish and ending sealant at real joints saved 2,682. No new textures or material types. |
| Electrical supports | 79 junction boxes, clip backs and lamp bases meet the face and clear every joint. |

Run `node --test tools/qa/depot_barriers.test.mjs`. For native review, repeat the following eye and aim positions in metres on the east side. The wide angles show the entire run. The narrower ones examine the same physical details closely.

| View | Eye x, y, z | Aim x, y, z | Horizontal FOV |
|---|---|---|---|
| Field-side walk | 49.88, 1.61, 9.11 | 51.44, 1.68, 12.12 | 93° |
| Toe | 49.96, 1.62, 10.12 | 51.25, 0.395, 11.08 | 68° |
| Crown | 50.13, 1.62, 11.65 | 51.37, 2.99, 11.51 | 67° |
| Work-side return | 53.28, 1.61, 8.98 | 51.61, 1.77, 12.13 | 93° |
| Junction box | 52.65, 1.61, 9.74 | 51.68, 2.65, 11.07 | 74° |
| Reverse light | 49.90, 1.64, 9.56 | 51.39, 1.59, 11.22 | 80° |
