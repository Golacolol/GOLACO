// Project a user-picked colour onto the same RGB ramp as PlayerVisual.
export function sampledTone(r:number,g:number,b:number) {
  const t=((r-78)*155+(g-44)*125+(b-30)*92)/(155**2+125**2+92**2);
  return Math.max(0,Math.min(1,Math.round(t*100)/100));
}

export function studioPhoto(host:HTMLElement, tone:HTMLInputElement, setPortrait:(src:string|null)=>void) {
  host.innerHTML=`<h3>Photo reference</h3>
    <input aria-label="Choose a local portrait" type="file" accept="image/jpeg,image/png,image/webp">
    <div hidden><canvas width="240" height="240" aria-label="Click skin to sample a tone"></canvas>
    <p>Tap skin to sample a shade. Adjust for lighting.</p>
    <label>Zoom<input type="range" min="1" max="5" step=".01" value="1"></label>
    <label>Horizontal<input type="range" value="50"></label>
    <label>Vertical<input type="range" value="50"></label>
    <button type="button">Use cropped portrait</button></div>
    <button type="button" data-remove>Remove portrait</button><small role="status"></small>`;
  const file=host.querySelector("input")!, panel=host.querySelector("div")!;
  const canvas=host.querySelector("canvas")!, ctx=canvas.getContext("2d")!;
  const status=host.querySelector("small")!;
  const [zoom,x,y]=panel.querySelectorAll("input");
  file.onchange=async()=>{
    const source=file.files?.[0];
    if (!source) return;
    panel.hidden=true;
    try {
      const image=await createImageBitmap(source);
      if (!host.isConnected || file.files?.[0]!==source) { image.close(); return; }
      zoom.value="1"; x.value=y.value="50";
      const draw=()=>{
        const side=Math.min(image.width,image.height)/zoom.valueAsNumber;
        ctx.fillStyle="#122d24";
        ctx.fillRect(0,0,240,240);
        ctx.drawImage(image,(image.width-side)*x.valueAsNumber/100,(image.height-side)*y.valueAsNumber/100,side,side,0,0,240,240);
      };
      panel.oninput=draw;
      panel.hidden=false;
      status.textContent="";
      draw();
    } catch { status.textContent="Choose a valid JPEG, PNG or WebP image."; }
  };
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect();
    const coord=(v:number)=>Math.min(235,Math.max(0,Math.round(v*240)-2));
    const pixels=ctx.getImageData(coord((e.clientX-rect.left)/rect.width),coord((e.clientY-rect.top)/rect.height),5,5).data;
    const rgb=[0,0,0];
    for(let i=0;i<pixels.length;i+=4) for(let c=0;c<3;c++) rgb[c]+=pixels[i+c]/25;
    tone.value=String(sampledTone(rgb[0],rgb[1],rgb[2]));
    tone.dispatchEvent(new Event("input",{bubbles:true}));
  };
  panel.querySelector("button")!.onclick=()=>{
    setPortrait(canvas.toDataURL("image/jpeg",.84));
    status.textContent="Crop ready. Save to apply.";
  };
  host.querySelector<HTMLButtonElement>("[data-remove]")!.onclick=()=>{
    setPortrait(null);
    status.textContent="Portrait cleared. Save to apply.";
  };
}
