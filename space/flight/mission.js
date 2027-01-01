import { projectList } from "../../src/content/portfolio-catalog.js";
import { en } from "../../src/i18n/locales/en.js";
import { it } from "../../src/i18n/locales/it.js";
import { SITE_CONFIG } from "../../src/config/site-config.js";
import { forward, scanRange } from "./simulation.js";

// The dossier sequence uses the Unity mapping in unity-world.js.
export const signals = [
  { id: "core", name: "Core", seconds: 1.2 },
  { id: "missions", name: "Missions", seconds: 1.45 },
  { id: "case", name: "Case File", seconds: 1.65 },
  { id: "loadout", name: "Loadout", seconds: 1.35 },
  { id: "signals", name: "Signals", seconds: 1.3 },
  { id: "comms", name: "Comms", seconds: 1.15 },
];

// Capture the current dossier once; select the next beacon when the dossier closes.
export function createMissionRoute(route) {
  let index=0, awaitingDossier=false;
  return {
    get current(){return route[index]??null;},
    get completed(){return index;},
    get finished(){return index===route.length;},
    get awaitingDossier(){return awaitingDossier;},
    capture(id){
      if(awaitingDossier || !route[index] || route[index].id!==id) return false;
      awaitingDossier=true;
      return true;
    },
    advance(){
      if(!awaitingDossier) return false;
      awaitingDossier=false;
      index++;
      return true;
    },
  };
}

// Free flight never changes the route's completed count. While a scan is held its
// owner remains fixed, so turning across two planets can't transfer progress.
export function freeScanTarget(ship,route,previous,held) {
  if(held&&previous)return previous;
  const facing=forward(ship);
  let best=null,score=-Infinity;
  for(const entry of route) {
    const dir=entry.position.map((v,i)=>v-ship.position[i]);
    const d=Math.hypot(...dir);
    if(d<1e-5 || d-entry.radius>(entry.scanRange??scanRange))continue;
    const alignment=dir.reduce((sum,v,i)=>sum+v*facing[i],0)/d;
    if(alignment<.89)continue;
    const rank=alignment-.001*d;
    if(rank>score){best=entry;score=rank;}
  }
  return best;
}

export function contactDossier(lang,config=SITE_CONFIG) {
  const t=(lang==="it"?it:en).contact;
  const {email,telegram,linkedin}=config.links;
  return {links:[
    {label:"Email",detail:email.replace(/^mailto:/,""),href:email,external:false},
    {label:t.telegram,href:telegram,external:true},
    {label:t.linkedin,href:linkedin,external:true},
  ],qr:{label:t.telegramQr,alt:t.telegramQrAlt,image:config.assets.telegramQr,href:telegram}};
}

export function language(win = window) {
  let saved;
  try { saved = win.localStorage.getItem("portfolio-locale"); } catch { /* Optional. */ }
  for (const candidate of [new URLSearchParams(win.location.search).get("lang"), saved, win.navigator.language]) {
    const code = candidate?.toLowerCase().split("-")[0];
    if (code === "it" || code === "en") return code;
  }
  return "en";
}

export function dossier(target, lang) {
  const local = lang === "it";
  const t = local ? it : en;
  const card=(title,body="",meta="",image="")=>({title,body,meta,image});
  const action=(label,href)=>({label,href});
  const project=(p,href,label=t.projects.common.openPublisher,preview)=>({
    ...card(p.title,p.body,p.metaEngine+" / "+p.metaType),
    proof:p.proof,preview,
    action:action(label,href),
  });
  const catalog = projectList(lang).map((p) => ({
    ...card(p.title,p.description,p.meta), proof:p.role, action:p.links[0], group:p.group,
    preview:p.id==="catalyst"?"catalyst/dashboard.png":undefined,
  }));
  const hero=t.hero, cs=t.caseStudy;
  const content={
    core:{title:hero.panelRole,summary:hero.lead,cards:[
      card(hero.enginesValue,"",hero.enginesLabel),card(hero.mobileValue,"",hero.mobileLabel),
    ]},
    missions:{title:t.header.projects,summary:local?"Progetti web, mobile e realtà estesa.":"Web, mobile and extended reality projects.",cards:[
      ...catalog.filter((entry)=>entry.group==="engineering"),
      project(t.projects.humanBody,SITE_CONFIG.links.humanBodyPublisher,undefined,"human-body/cover.png"),
      project(t.projects.solarSystem,SITE_CONFIG.links.solarSystemPublisher,undefined,"solar-system/cover.png"),
      project(t.projects.securKey,SITE_CONFIG.links.securKeyPublisher,undefined,"securkey/cover.png"),
      project(t.projects.dino,SITE_CONFIG.links.steamDinoVr,t.projects.dino.openSteam,"dino-vr/cover.png"),
      ...catalog.filter((entry)=>entry.group==="games"),
    ]},
    case:{title:t.projects.virgo.title,summary:cs.context,
      actions:[
        action(t.projects.virgo.conference,SITE_CONFIG.links.virgoConference),
        action(t.projects.virgo.relatedRepo,SITE_CONFIG.links.virgoRepository),
      ],cards:[
      card(cs.problemTitle,cs.problem),card(cs.roleTitle,cs.role),card(cs.builtTitle,cs.built),
    ]},
    loadout:{title:t.header.skills,summary:local?"Gli strumenti che porto con me, dal 3D al codice.":"The tools I bring with me, from 3D to code.",cards:[
      card(hero.enginesValue,"",hero.enginesLabel),card(hero.mobileValue,"",hero.mobileLabel),
      card(hero.focusValue,"",hero.focusLabel),card(hero.backgroundValue,"",hero.backgroundLabel),
    ]},
    signals:{title:local?"Badge e attestati":"Badges and credentials",summary:local?"Un percorso tra formazione e game jam.":"A journey through training and game jams.",cards:[
      card("Unreal Engine Technical Art","","","badge-technical-art.png"),
      card("Summer Camp 2024","","","badge-summer-camp-2024.png"),
      card("Winter Game Jam 2024","","","badge-winter-game-jam-2024.png"),
    ]},
    comms:{title:t.header.contact,summary:t.contact.body,cards:[],contacts:contactDossier(lang)},
  };
  return content[target.id];
}

export const copy = {
  it: { back: "← Portfolio", camera: "Camera", align: "Allinea", aim: "Punta il segnale", far: "Avvicinati", ready: "Pronto a scansionare", captured: "Segnale decifrato", scan: "Scansiona", reverse: "Indietro", thrust: "Spinta", boost: "Boost", brake: "Freno", help: "W/S movimento · trascina o usa le frecce · Shift boost · X freno · tieni F per scansionare · R allinea · V cambia camera", close: "Riprendi il volo", touchHelp: "Trascina per virare · tieni premuto Scansiona quando sei a portata" },
  en: { back: "← Portfolio", camera: "Camera", align: "Align", aim: "Aim at the signal", far: "Fly closer", ready: "Ready to scan", captured: "Signal decoded", scan: "Scan", reverse: "Reverse", thrust: "Thrust", boost: "Boost", brake: "Brake", help: "W/S move · drag or use arrows · Shift boost · X brake · hold F to scan · R align · V camera", close: "Continue flight", touchHelp: "Drag to steer · hold Scan when in range" },
};
