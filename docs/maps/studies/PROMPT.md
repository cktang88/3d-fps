# From a game view to a location photograph

Give the following brief to an agent with access to the game, image search and an image editor. Attach an **unaltered game frame**. An image generator alone cannot verify the history or construction of a site.

## Reusable brief

> Act as a location scout and architectural photographer. Study the supplied frame before changing anything. In three sentences, describe what this place is for, how a person would move through it and what in the frame supports your interpretation. Label uncertain details as guesses. Identify the horizon, the nearest structural edge, the farthest recognizable landmark and the open paths between them.
>
> Find and **look at** real photographs of a working place like this one. Include a wide view, a close construction detail and a surface under comparable light or weather. Record each source URL, the exact feature you observed and where it belongs in this frame. Look for useful evidence such as the way a shutter runs in its guides, which face of the wall catches rain, or how far melting snow travels indoors. Describe a plausible reason for each conspicuous object. Flag arbitrary obstacles for a separate layout review.
>
> Now make one photograph of this same place as if it had been built and used for years. Use the original as a locked viewfinder. Preserve the horizon, perspective, building footprints, readable signs, passage widths, light direction and time of day. Rebuild the visible materials and joints from the evidence. Show what supports each object, how it meets the next surface, what gets maintained and where contact or weather leaves marks. Keep unused areas quiet. Make a single, naturally exposed, deep-focus mirrorless photograph with a rectilinear lens matching the frame. Keep texture in the highlights and detail in the shadows. Exclude new lettering, people, HUD, stylized grading and artificial blur.
>
> Save the untouched original, source notes, exact image instruction and full-resolution result separately. Compare the two frames using the fixed landmarks. Reject a shifted camera or a blocked route. If one detail fails, change that detail alone and repeat with the same original. Hand the evidence and the new game renders to an independent reviewer.

## Reproduce these six studies

1. Use [the image template](template.txt). Replace `[SCENE]` with the observed layout, construction and wear for one view. Each map directory stores the **actual** filled `prompt.txt`. The editor received one image, `source.png`, with transparency off. Keep real photo credits and discussion outside the image instruction.
2. Save the generated frame at its native dimensions. Here `target.webp` is a quality-94 WebP export. Keep generated references out of the game assets. Check perspective against the original before borrowing any feature. The template's 24 mm is a visual cue. At 16:9, the game's 95° horizontal field of view corresponds to about 16.5 mm across a 36 mm sensor. Prefer the measured angle when resolving a disagreement.
3. Model the highest-impact change in the world. Recheck the approach and adjoining paths. If a wall needs to move, adjust its physical geometry and visibility data together. Confirm the route, spawn protection and collision tests before accepting the move.
4. Re-render with the original poses. Give [the independent review brief](judge.txt) to a different agent with the job IDs and camera names. Use its observations to choose the next change. Keep a failed score visible while the work remains open.

## Why this prompt is structured this way

[OpenAI's image prompting guide](https://developers.openai.com/api/docs/guides/image-prompting) recommends describing the input's role, stating what survives an edit and making focused revisions. That is why the original supplies the camera and the photographs supply evidence for individual materials. [Google's photographic scene guidance](https://aistudio.google.com/docs/image-generation) and [Imagen's prompt guide](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/image/img-gen-prompt-guide) connect framing, lighting, lens and texture to the intended result. A concrete request like “keep the floor grate sharp all the way to the door and show the window reflected only in wet patches” gives a reviewer something visible to check.

## Capture a new comparison

The [implementation assignment](implementation.txt) and [judge instructions](judge.txt) are the working prompts from this study. Their scratch paths and job IDs refer to the original session. The durable inputs are the map directories and the camera lists in [map_photo.mjs](../../../tools/qa/map_photo.mjs).

With the shared QA runner active, run the following from the checkout. Replace `depot` with any of the six map IDs. The first command returns a job ID. Wait for its result before editing the map, then run the same command again after the change.

```sh
node tools/qa/map_photo.mjs depot --study
node tools/qa/check_photos.mjs --strict BASELINE_JOB RETAKE_JOB
```

Require four matched standing views. Strict mode also checks the browser backend, GPU name, output and internal sizes, camera sequence and frame counts. In `tools/qa/results/JOB_ID`, keep the first camera's original PNG as the game baseline and its later PNG as the retake. Keep the source used to generate the target intact even when work on the main branch has moved the game forward. Update the secondary views as pairs. The [comparison viewer](../compare.html#studies/depot) reads these directly from disk.
