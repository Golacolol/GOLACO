// Run after prepare-athlete.py. Preserve vertex IDs for shared normals and joint weights.
const { MeshoptSimplifier } = require("meshoptimizer");
const data = require("../src/ui/athlete.json");
const fs = require("node:fs");
MeshoptSimplifier.ready.then(() => {
  const reduced = {};
  for (const [part, count] of Object.entries({head: 1250, arm: 800})) {
    const {indices, positions} = data[part];
    const [result] = MeshoptSimplifier.simplify(
      Uint32Array.from(indices), Float32Array.from(positions), 3, 3 * count, .025, ["LockBorder"]
    );
    reduced[part] = Array.from(result);
    console.log(part, result.length / 3);
  }
  fs.writeFileSync(__dirname + "/../src/ui/athlete-distance.json", JSON.stringify(reduced) + "\n");
});
