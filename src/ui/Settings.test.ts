/** @vitest-environment jsdom */
import { expect, it } from "vitest";
import { SettingsMenu } from "./Settings";
import { DEFAULT_SETTINGS } from "../core/SaveManager";

it("saves extra match sounds separately from master audio",()=>{
  const menu=new SettingsMenu(document.createElement("div"));
  menu.render(DEFAULT_SETTINGS,[],{section:"audio"});
  const toggle=menu.root.querySelector<HTMLInputElement>("#extra-match-sounds")!;
  expect(toggle.checked).toBe(false);
  toggle.click();
  expect(menu.read()).toMatchObject({extraMatchSounds:true,audioEnabled:true});
  menu.render({...DEFAULT_SETTINGS,...menu.read()},[],{section:"audio"});
  expect(menu.root.querySelector<HTMLInputElement>("#extra-match-sounds")!.checked).toBe(true);
});
