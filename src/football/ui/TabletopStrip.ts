import { contrastingKitText } from "../../ui/kitContrast";
import { kitMarkerHtml, playerImagesFor } from "../../ui/Portrait";
import { escapeHtml } from "../../ui/playerCardShared";

import type { SquadPlayer } from "../../core/Database";

export const tabletopStrip = `
      <div class="hud-bottom">
        <div class="hud-slot hud-home-slot"><div class="hud-card hud-home-card" data-card="home"></div></div>
        <button type="button" class="radar" data-tool="formation" aria-label="Open Formation" title="Formation">
          <canvas id="radar-canvas" width="320" height="208"></canvas>
        </button>
        <div class="hud-slot hud-opp-slot"><div class="hud-card hud-opp-card" data-card="away"></div></div>
      </div>
`;

export function fillTabletopCard(root:HTMLElement,side:"home"|"away",abbr:string,color:string,
    role:string,member?:SquadPlayer) {
  const el=root.querySelector<HTMLElement>('[data-card="'+side+'"]')!;
  const teamId=member?.membership?.teamId;
  const key=[member?.player.id,role,color,playerImagesFor(teamId)].join("-");
  if (el.dataset.key===key) return;
  el.dataset.key=key;
  const primaryColor=color;
  const player=member?.player ?? {displayName:role};
  const number=member?.shirtNumber ?? 0;
  el.style.setProperty("--hud-primary",primaryColor);
  el.innerHTML=`
    ${kitMarkerHtml(player,number,{teamId,primaryColor,textColor:contrastingKitText(primaryColor),className:"kit-marker-hud"})}
    <div><div class="tag">${escapeHtml(abbr)} · ${role}</div>
    <div class="row"><span class="num">${number ? "#"+number : ""}</span>
    <span class="name">${escapeHtml(player.displayName.toUpperCase())}</span></div>
    <div class="stats">${member ? member.player.primaryPosition+" · OVR "+member.overall : role}</div></div>`;
}
