import { dossier } from "../flight/mission.js";

const planets={
  earth:["Terra","Earth","#78d9fa"], jupiter:["Giove","Jupiter","#ffc58b"],
  mars:["Marte","Mars","#ffab98"], saturn:["Saturno","Saturn","#e5c28a"],
  venus:["Venere","Venus","#ffd98c"], neptune:["Nettuno","Neptune","#a8afff"],
};

export function createDossierView(root,lang,ui){
  const get=id=>root.querySelector("#"+id);
  const local=lang==="it";
  const dialog=get("dossier"), title=get("dossierTitle"), summary=get("dossierBody");
  const content=get("dossierCards"), scroll=get("dossierScroll"), contacts=get("dossierContacts");
  const dossierActions=get("dossierActions");
  function link(label,href,external){
    const a=root.createElement("a");
    a.className="button";
    a.textContent=label;
    a.href=href;
    if(external){a.target="_blank";a.rel="noopener noreferrer";}
    return a;
  }
  function showAction(entry,context=""){
    const a=link(entry.label,entry.href,true);
    a.classList.add("dossier-action");
    a.setAttribute("aria-label",context?entry.label+": "+context:entry.label);
    return a;
  }
  function showContacts(data){
    contacts.replaceChildren();
    contacts.hidden=!data;
    if(!data)return;
    const actions=root.createElement("div");
    actions.className="comms-actions";
    for(const entry of data.links){
      const a=link(entry.detail??entry.label,entry.href,entry.external);
      if(entry.detail)a.setAttribute("aria-label",entry.label+": "+entry.detail);
      actions.append(a);
    }
    const qr=root.createElement("details"), action=root.createElement("summary");
    action.textContent=data.qr.label;
    qr.className="comms-qr";
    const telegram=link("",data.qr.href,true);
    const image=root.createElement("img");
    image.src="../"+data.qr.image;
    image.alt=data.qr.alt;
    image.width=image.height=150;
    telegram.append(image);
    qr.append(action,telegram);
    contacts.append(actions,qr);
  }
  get("close").textContent=ui.close;
  return {open(target,bodyId,index,total){
    const data=dossier(target,lang);
    const [it,en,accent]=planets[bodyId];
    dialog.dataset.planet=bodyId;
    dialog.style.setProperty("--dossier-accent",accent);
    get("dossierLabel").textContent="Dossier / "+String(index+1).padStart(2,"0");
    get("dossierStatus").textContent=ui.captured;
    get("dossierSource").textContent=(local?it:en)+" / "+target.name;
    title.textContent=data.title;
    summary.textContent=data.summary;
    dossierActions.replaceChildren(...(data.actions??[]).map(entry=>showAction(entry)));
    dossierActions.hidden=!data.actions?.length;
    showContacts(data.contacts);
    get("dossierCount").textContent=String(index+1).padStart(2,"0")+" / "+String(total).padStart(2,"0");
    content.replaceChildren(...data.cards.map((card,i)=>{
      const item=root.createElement("li"), heading=root.createElement("h3");
      item.className="dossier-card";
      if(card.image){
        const art=root.createElement("img");
        art.src="../assets/images/badges/"+card.image;
        art.alt="";
        item.append(art);
      }
      const code=root.createElement("span");
      code.className="dossier-card-code";
      code.textContent=card.meta||String(i+1).padStart(2,"0");
      heading.textContent=card.title;
      item.append(code,heading);
      if(card.body){
        const description=root.createElement("p");
        description.textContent=card.body;
        item.append(description);
      }
      if(card.proof){
        const proof=root.createElement("p");
        proof.className="dossier-card-proof";
        proof.textContent=card.proof;
        item.append(proof);
      }
      if(card.action)item.append(showAction(card.action,card.title));
      return item;
    }));
    content.hidden=!data.cards.length;
    dialog.showModal();
    scroll.scrollTop=0;
    title.focus({preventScroll:true});
  }};
}
