# GOLAÇO player rebuild · 20 December 2026

The standalone Plymouth Argyle prototype is the visual baseline. Run
`node studio/build.mjs` from the repository root to create the offline v7 preview and run `node studio/test.cjs` to check the rig.
The bundled v1 HTML is the recovered input. The v7 changes are integrated into the main game source. Build the game from the repository root with `npm run build` and run `npm test` for the full suite.

1. **Kit panel prototype.** Preserve the face and hair. Review the shirt silhouette, neck and hands from front, side and back on all four players, including keeper gloves. Use MakeHuman with MPFB2 in Blender for the next authored body and export a rigged GLB. Check each asset's licence before distribution.
2. **Motion.** Inspect walk, run, kick, headers, throw-ins and keeper actions at normal and reduced speed, especially foot contact, wrist angles and the supporting knee. Study Striker 3D for Three.js rigging, materials, animation mixers and fallback. Evaluate SoccerKicks for football actions and inverse kinematics. The offline v7 uses procedural poses and two-segment leg inverse kinematics.
3. **Personalisation.** Map the approved rig to the existing database, proportions, faces, hair, shirt printing, home and away kits and keeper equipment. Test starter and substitute changes in the kit panel.
4. **Match rollout.** Retain procedural fallback. Compare 22 players against the current frame time, memory use and draw calls on desktop and mobile. Check lighting, shadows, replay and distant views before switching.

Other research leads from the previous discussion include AI4Animation, Avatar Stage, SoccerViewer, Google Research Football and glTF Transform. No third-party model or animation imports are implied by this list.

## Rig checkpoint · v4

Run `node studio/export.mjs` after building. This creates GOLACO-Footballer.glb from the first Studio player. It contains 13 joints and three in-place clips. The arm and leg skin uses two-joint blending. The remaining parts follow individual joints. The GLB uses plain materials without the preview's kit artwork, lettering or separate ball.

The export check reloads the GLB, evaluates the skin and compares local joint transforms with the Studio at 24 points per clip. The preview's Kick action includes a ball with a timed release at 0.851 seconds. The trajectory is a visual demonstration. The match simulation is unchanged.

Next, inspect the exported armature in Blender, check shoulder and hip deformation and refine the clothing weights before integrating with the kit panel.

## Running cycle · v5

The Studio opens on Run. Inspect Side at half speed for contact, heel lift and recovery. The full cycle takes 0.646 seconds and the planted ankle moves back at 1.94 metres per cycle, equivalent to 3.0 m/s. This is an in-place running clip. Match playback speed should follow ground speed. Rebuild the HTML before running the tests and exporting the GLB.

## Walking cycle · v6

Walk opens by default. The 1.08-second two-step loop covers 1.30 metres at the corresponding ground speed. The ankle rolls from heel to toe with a short double-support phase. Check the planted foot from the front and the clearance of the swinging boot from the side. Run and Kick retain the v5 animation data.

## Match integration · v7

The tested base is 074be582068b0744e634fe7a18064eecc3a7104f. The match uses the shared procedural poses directly. The two GLBs are editable exports. They do not replace the existing kit textures or database. The Kit panel and matches share the same model factory. Custom skinned assets retain their existing animation path.

The game source in `src/` is authoritative. It includes Studio and Detail controls, the selected player's close-up, shirt name printing and weighted limbs in the kit panel. The match uses lighter shared geometry and the same movement curves.

The historical patch and installer cover the match changes on the original base only. They omit the separate kit panel changes. Do not reapply them to this integrated tree.

For Studio, run `node studio/build.mjs`, `node studio/test.cjs` and `node studio/export.mjs`. Select Catch or Dive to load the goalkeeper. Use the side view for header contact and overhead release. The Studio ball demonstrates timing. The live game keeps its simulation, set pieces and save decisions.

Next checks include live camera framing, player substitutions, replay, 22-player frame time on desktop and mobile, and rig inspection in Blender. No production deployment yet.

## Athlete inspection · v8

The Kit Panel Studio view uses the MakeHuman-derived regions described in [ASSETS.md](ASSETS.md). The standalone inspection opens in Run and uses the same Kit Panel model factory. The Athlete button switches to the earlier procedural figure for comparison. The motion check compares all four athletes with the v5 run and the v7 walk and run. The standalone inspection remains a snapshot of the review build.

## Live match integration

Starters and substitutions now use the Athlete geometry except where a custom rig is loaded. Beyond 19 metres the renderer uses reduced head and arm triangles and hides the surname. Inside 16 metres it restores the full figure. Benchmark the 22-player scene on mobile before selecting a further low-detail tier.

Pause → Onscreen Controls saves a device preference for football matches. Touch devices keep Pause available when controls are off. In attack, square and circle trigger the backward and forward quick passes, cross shoots and triangle passes. In defence they switch, call support, slide and charge the goalkeeper respectively. Steering to the rim sprints. Check both orientations and the keeper transition on real devices.
