# Player Studio v8 anatomy

The head, exposed short-sleeved arms with hands and exposed leg regions in `src/ui/athlete.json` derive from the [MakeHuman HM08 base](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj) and four [macrodetail targets](https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data/targets/macrodetails). Each source file carries an explicit CC0 release. Credited creators include Data Collection AB, Joel Palmius and Jonas Hauquier. See [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

From the repository root, run `python3 studio/prepare-athlete.py /path/to/makehuman/data` using a MakeHuman source checkout with original line endings. The script checks each Git blob ID, applies a common adult body blend and muscularity adjustment, extracts only the required regions, aligns them to the GOLAÇO joints and quantises the coordinates. The game mirrors the limb geometry and assigns weights at the elbows and knees. No player portrait or ethnicity is used to select the shape.

Run `node studio/build-athlete.cjs` to build the inspection HTML and `node studio/check-athlete.cjs` to compare local transforms against v7. Run `node studio/reduce-athlete.cjs` after regenerating the source mesh to rebuild the distant match indices in `src/ui/athlete-distance.json`. The v7 GLB exports are unchanged.
