/** 512px wrap. The front seam repeats at 0/512, the back number is at 256. */
export function paintFabric(c: CanvasRenderingContext2D, base: string, accent: string, design: string) {
  if (design === "Plain" || design === "Contrasting sleeves") return;
  c.save();
  c.fillStyle = accent;
  c.strokeStyle = accent;
  switch (design) {
    case "Pinstripes":
    case "Stripes": {
      const step = design === "Stripes" ? 64 : 32;
      const width = design === "Stripes" ? 32 : 3;
      for (let x = 0; x < 512; x += step) c.fillRect(x + (step-width)/2, 0, width, 512);
      break;
    }
    case "Hoops":
      for (let y = 36; y < 512; y += 108) c.fillRect(0, y, 512, 54);
      break;
    case "Half-and-half":
    case "Quarters":
      for (const x of [0,256]) {
        c.fillRect(x,0,128,design === "Quarters" ? 256 : 512);
        if (design === "Quarters") c.fillRect(x+128,256,128,256);
      }
      break;
    case "Single stripe":
    case "Cross":
    case "Chest band":
      if (design !== "Chest band") for (const x of [0,512]) c.fillRect(x-22,0,44,512);
      if (design !== "Single stripe") c.fillRect(0,150,512,74);
      break;
    case "Sash":
    case "Double sash":
    case "Chevron":
      for (const x of [0,512]) {
        c.lineWidth = 44;
        c.beginPath();
        c.moveTo(x-115,design === "Chevron" ? 92 : 0);
        if (design === "Chevron") c.lineTo(x,210);
        c.lineTo(x+115,design === "Chevron" ? 92 : 512);
        c.stroke();
        if (design === "Double sash") {
          c.strokeStyle = "#1548a3";
          c.beginPath(); c.moveTo(x-71,0); c.lineTo(x+159,512); c.stroke();
          c.strokeStyle = accent;
        }
      }
      break;
    case "Checkers":
      for (let y = 0; y < 8; y++) for (let x = y%2; x < 8; x+=2) c.fillRect(x*64,y*64,64,64);
      break;
    case "Gradient": {
      const grad = c.createLinearGradient(0,90,0,512);
      grad.addColorStop(0,base);
      grad.addColorStop(1,accent);
      c.fillStyle = grad;
      c.fillRect(0,0,512,512);
      break;
    }
    default: {
      // Original rhythmic weave for printed shirts, with a vertical variant for Argyle.
      const water = design === "Water";
      c.globalAlpha = water ? .72 : design === "Zigzag" ? .84 : .13;
      c.lineWidth = water ? 13 : 9;
      for (let i = -32; i < 544; i+=32) {
        c.beginPath();
        for (let j = 0; j <= 512; j+=16) {
          const k = i + (water ? 9*Math.sin(i*.066+j*.055) : j%32 ? 17 : 0);
          c.lineTo(water ? k : j, water ? j : k);
        }
        c.stroke();
      }
    }
  }
  c.restore();
  // Solid number panel keeps light ink legible across two-colour stripes.
  c.fillStyle = base;
  c.fillRect(169,133,174,239);
}
