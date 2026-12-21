/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import * as THREE from "three";
import { CrowdFaces } from "./CrowdFaces";

it("keeps a portrait on its supporter through movement and camera cuts", async () => {
  const drawImage = vi.fn();
  const context = {drawImage} as unknown as CanvasRenderingContext2D;
  const canvas: { getContext(type: "2d"): CanvasRenderingContext2D | null } = HTMLCanvasElement.prototype;
  vi.spyOn(canvas,"getContext").mockReturnValue(context);
  vi.stubGlobal("Image",class {
    naturalWidth = 300;
    naturalHeight = 400;
    async decode() {}
  });
  const parent = new THREE.Group();
  const fans = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),1);
  const faces = new CrowdFaces(parent,[fans],["profile.webp"]);
  try {
    await vi.waitFor(()=>expect(parent.children.length).toBe(1));
    expect(drawImage).toHaveBeenCalledWith(expect.anything(),0,50,300,300,0,0,96,96);
    const page = parent.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    fans.setMatrixAt(0,new THREE.Matrix4().makeTranslation(10,2,7));
    faces.sync();
    page.getMatrixAt(0,matrix);
    expect(matrix.elements[13]).toBe(2);
    fans.visible = false;
    faces.sync();
    page.getMatrixAt(0,matrix);
    expect(matrix.determinant()).toBe(0);
    fans.visible = true;
    faces.sync();
    page.getMatrixAt(0,matrix);
    expect(matrix.elements[12]).toBe(10);
  } finally {
    faces.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it("assigns each decodable image to a distinct occupied seat and leaves an empty folder alone", async () => {
  const group = new THREE.Group();
  const fans = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 8);
  for (let i=0; i<8; i++) fans.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i+1,0,0));
  const drawImage = vi.fn();
  const canvas: {getContext(type:"2d"): CanvasRenderingContext2D | null} = HTMLCanvasElement.prototype;
  vi.spyOn(canvas,"getContext").mockReturnValue({drawImage} as unknown as CanvasRenderingContext2D);
  vi.stubGlobal("Image",class {
    naturalWidth = 160;
    naturalHeight = 160;
    src = "";
    async decode() { if (this.src === "bad.png") throw new Error("bad image"); }
  });
  const empty = new CrowdFaces(group,[fans],[]);
  expect(group.children).toHaveLength(0);
  const faces = new CrowdFaces(group,[fans],["first.png","second.webp","bad.png","third.jpg"]);
  try {
    await vi.waitFor(()=>expect(group.children).toHaveLength(1));
    const mesh = group.children[0] as THREE.InstancedMesh;
    expect(mesh.count).toBe(3);
    const seats = new Set<number>();
    for (let i=0;i<mesh.count;i++) {
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(i,matrix);
      seats.add(matrix.elements[12]);
    }
    expect(seats.size).toBe(3);
    expect(drawImage.mock.calls.map(([pic])=>pic.src).sort()).toEqual(["first.png","second.webp","third.jpg"]);
  } finally {
    faces.dispose();
    empty.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
  expect(group.children).toHaveLength(0);
});
