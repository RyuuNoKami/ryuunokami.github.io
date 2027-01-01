import { dossier } from "../flight/mission.js?v=terminal1";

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
  const dossierActions=get("dossierActions"),nav=get("dossierReadingNav"),prev=get("dossierPrev"),next=get("dossierNext"),counter=get("dossierPage");
  const touch=()=>root.documentElement.hasAttribute("data-touch-flight");
  nav.setAttribute("aria-label",local?"Pagine del dossier":"Dossier pages");
  prev.setAttribute("aria-label",local?"Pagina precedente":"Previous page");
  next.setAttribute("aria-label",local?"Pagina successiva":"Next page");
  const projectGrid=get("dossierProjects"),projectDetail=get("dossierProjectDetail"),projectBack=get("dossierProjectBack");
  projectGrid.setAttribute("aria-label",local?"Scegli un progetto":"Choose a project");
  projectBack.textContent=local?"Tutti i progetti":"All projects";
  let projects=null,selected=-1,proofPage=false;
  const archiveLabel=get("dossierArchiveSelector"),archiveSelect=get("dossierArchiveSection"),archiveLabelText=get("dossierArchiveLabel");
  let archiveModel=null,archiveState=null,archiveIsLive=null,contentRevision=0,detailRevision=0;
  // Archive is prepared by an external owner; this view NEVER admits or
  // opens it. Retained callbacks cannot act after close/owner invalidation.
  function viewLive(){
    if(!dialog.open)return false;
    if(!archiveModel)return true;
    const model=archiveModel,state=archiveState;
    try{return archiveIsLive?.()===true&&dialog.open&&archiveModel===model&&archiveState===state;}catch{return false;}
  }
  function archiveAction(action){
    if(!archiveModel||!viewLive())return false;
    const result=archiveModel.transition(archiveState,action);if(!result.accepted)return false;
    archiveState=result.state;const v=archiveModel.read(archiveState);
    selected=archiveState.projectIndex??-1;lastSelected=v.returnProjectIndex??0;proofPage=v.proof;pageIndex=v.pageIndex;
    return true;
  }
  function archiveDescription(id){if(archiveModel){if(id)dialog.setAttribute("aria-describedby",id);else dialog.removeAttribute("aria-describedby");}}
  function focusCurrent(target){
    if(!target||!viewLive())return;
    if(archiveModel&&(target.isConnected===false||target.hidden||target.disabled||target.inert||
      target.closest?.("[hidden],[inert]")||typeof target.getClientRects==="function"&&!target.getClientRects().length))return;
    if(viewLive())target.focus({preventScroll:true});
  }
  function node(tag,className,text){const n=root.createElement(tag);if(className)n.className=className;if(text)n.textContent=text;return n;}
  function preview(card,i){
    const box=node("span","project-preview");box.setAttribute("aria-hidden","true");
    if(card.preview){const img=node("img");img.src="../assets/images/projects/"+card.preview;img.alt="";box.append(img);}
    else{box.append(node("span","project-emblem",String(i+1).padStart(2,"0")));}
    return box;
  }
  function buildProjects(cards){
    const revision=contentRevision;
    projectGrid.replaceChildren(...cards.map((card,i)=>{
      const button=node("button","project-tile");button.type="button";button.dataset.projectIndex=String(i);
      button.append(preview(card,i),node("span","project-tile-title",card.title));
      button.addEventListener("click",()=>{
        if(revision!==contentRevision||!viewLive())return;
        if(archiveModel){if(!archiveAction({type:"project",index:i}))return;}
        else{selected=i;proofPage=false;}
        renderProject(true);
      });return button;
    }));
  }
  function renderProject(focus=false){
    const revision=++detailRevision;
    dialog.dataset.pageKind=selected<0?"projects":"project-detail";
    nav.hidden=true;content.hidden=true;dossierActions.hidden=true;contacts.hidden=true;
    summary.hidden=selected>=0;projectGrid.hidden=selected>=0;projectDetail.hidden=selected<0;projectBack.hidden=selected<0;
    if(selected<0){projectDetail.replaceChildren();archiveDescription("dossierBody");if(focus)focusCurrent(projectGrid.querySelector(`[data-project-index="${Math.max(0,lastSelected)}"]`));}
    else{
      const card=projects[selected];lastSelected=selected;
      const heading=node("h3","project-detail-title",card.title);heading.tabIndex=-1;
      const info=node("div","project-detail-info"),description=node("p","project-detail-copy",proofPage?card.proof:card.body);
      if(archiveModel){description.id="dossierArchiveDetailCopy";archiveDescription(description.id);}
      info.append(node("p","project-detail-tech",card.meta),heading,description);
      const actions=node("div","project-detail-actions");
      if(card.proof){const button=node("button","project-proof-toggle",proofPage?(local?"Descrizione":"Description"):(local?"Il mio contributo":"My contribution"));button.type="button";button.setAttribute("aria-pressed",String(proofPage));button.addEventListener("click",()=>{
        if(revision!==detailRevision||!viewLive())return;
        if(archiveModel){if(!archiveAction({type:"proof"}))return;renderProject("proof");}
        else{proofPage=!proofPage;renderProject(true);}
      });actions.append(button);}
      if(card.action)actions.append(showAction(card.action,card.title));
      if(actions.children.length)info.append(actions);
      projectDetail.replaceChildren(preview(card,selected),info);
      if(focus&&viewLive()){
        if(focus==="proof")focusCurrent(projectDetail.querySelector(".project-proof-toggle"));
        else focusCurrent(heading);
      }
    }
    scroll.scrollTop=0;
  }
  let lastSelected=0;
  projectBack.addEventListener("click",()=>{if(projects&&viewLive()){
    if(archiveModel){if(!archiveAction({type:"projectBack"}))return;}
    else{selected=-1;proofPage=false;}
    renderProject(true);
  }});
  let pages=[],pageIndex=0;
  function renderPage(){
    if(projects){renderProject();return;}
    projectGrid.hidden=true;projectDetail.hidden=true;projectBack.hidden=true;
    // Archive uses the existing logical pager even on desktop, with native
    // overflow as an accessibility fallback; scanned desktop remains unchanged.
    const paged=touch()||Boolean(archiveModel);nav.hidden=!paged;
    if(!pages.length)return;
    const page=pages[pageIndex],kind=page.kind;
    if(paged)dialog.dataset.pageKind=kind;else delete dialog.dataset.pageKind;
    summary.hidden=paged&&kind!=="overview";archiveDescription(summary.hidden?null:"dossierBody");
    content.hidden=!content.children.length||(paged&&kind!=="card");
    for(const item of content.children){
      item.hidden=paged&&item!==page.item;
      const split=Boolean(item.querySelector(".dossier-card-body")&&item.querySelector(".dossier-card-proof,.dossier-action"));
      const detail=paged&&split&&page.item===item&&page.detail;
      const body=item.querySelector(".dossier-card-body"),proof=item.querySelector(".dossier-card-proof"),action=item.querySelector(".dossier-action"),art=item.querySelector("img");
      if(body)body.hidden=Boolean(detail);
      if(art)art.hidden=Boolean(detail);
      if(proof)proof.hidden=Boolean(paged&&split&&!detail);
      if(action)action.hidden=Boolean(paged&&split&&!detail);
    }
    dossierActions.hidden=!dossierActions.children.length||(paged&&kind!=="actions");
    contacts.hidden=!contacts.children.length||(paged&&kind!=="contact"&&kind!=="qr");
    const links=contacts.querySelector(".comms-actions"),qr=contacts.querySelector(".comms-qr");
    if(links)links.hidden=paged&&kind!=="contact";
    if(qr){qr.hidden=paged&&kind!=="qr";if(paged)qr.open=kind==="qr";}
    prev.disabled=pageIndex===0;next.disabled=pageIndex===pages.length-1;
    counter.textContent=(pageIndex+1)+" / "+pages.length;
    scroll.scrollTop=0;
  }
  function changePage(delta){
    if(!viewLive())return;
    const target=pageIndex+delta;if(target<0||target>=pages.length)return;
    if(archiveModel){if(!archiveAction({type:"page",index:target}))return;}
    else pageIndex=target;
    renderPage();
  }
  prev.addEventListener("click",()=>changePage(-1));
  next.addEventListener("click",()=>changePage(1));
  new MutationObserver(()=>{if(viewLive())renderPage();}).observe(root.documentElement,{attributes:true,attributeFilter:["data-touch-flight"]});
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
  function renderContent(data,projectMode){
    contentRevision++;detailRevision++;
    projects=projectMode?data.cards:null;selected=-1;lastSelected=0;proofPage=false;
    if(projects)buildProjects(projects);else projectGrid.replaceChildren();
    title.textContent=data.title;
    summary.textContent=data.summary;
    dossierActions.replaceChildren(...(data.actions??[]).map(entry=>showAction(entry)));
    dossierActions.hidden=!data.actions?.length;
    showContacts(data.contacts);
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
        description.className="dossier-card-body";description.textContent=card.body;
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
    pages=[{kind:"overview"},...Array.from(content.children).flatMap(item=>{
      const first={kind:"card",item,detail:false};
      return item.querySelector(".dossier-card-body")&&item.querySelector(".dossier-card-proof,.dossier-action")
        ?[first,{kind:"card",item,detail:true}]:[first];
    }),
      ...(dossierActions.children.length?[{kind:"actions"}]:[]),
      ...(data.contacts?[{kind:"contact"},{kind:"qr"}]:[])];
    pageIndex=0;renderPage();
    scroll.scrollTop=0;
  }
  function prepareScan(target,bodyId,index,total){
    if(dialog.open)return false;
    const data=dossier(target,lang),planet=planets[bodyId];if(!data||!planet)return false;
    archiveModel=null;archiveState=null;archiveIsLive=null;
    delete dialog.dataset.archive;archiveLabel.hidden=true;archiveSelect.replaceChildren();
    get("dossierLabel").hidden=false;get("dossierSource").hidden=false;get("dossierCount").hidden=false;
    const [it,en,accent]=planet;
    dialog.dataset.planet=bodyId;dialog.style.setProperty("--dossier-accent",accent);
    get("dossierLabel").textContent="Dossier / "+String(index+1).padStart(2,"0");
    get("dossierStatus").textContent=ui.captured;
    get("dossierSource").textContent=(local?it:en)+" / "+target.name;
    get("dossierCount").textContent=String(index+1).padStart(2,"0")+" / "+String(total).padStart(2,"0");
    get("close").textContent=ui.close;dialog.setAttribute("aria-describedby","dossierBody");
    renderContent(data,target.id==="missions");return true;
  }
  function renderArchiveSection(){
    const v=archiveModel.read(archiveState);archiveSelect.value=v.section.id;
    get("dossierStatus").textContent=v.status;
    renderContent(v.content,v.section.id==="missions");
  }
  archiveSelect.addEventListener("change",()=>{
    if(!archiveModel)return;
    const old=archiveState.sectionId;
    if(!archiveAction({type:"section",id:archiveSelect.value})){archiveSelect.value=old;return;}
    if(archiveState.sectionId!==old)renderArchiveSection(); // same dialog, same selector focus
  });
  return {prepareScan,
    open(target,bodyId,index,total){
      if(!prepareScan(target,bodyId,index,total))throw Error("Dossier preparation unavailable");
      dialog.showModal();title.focus({preventScroll:true});return true;
    },
    prepareArchive(model,{isLive,closeLabel}={}){
      if(dialog.open||typeof isLive!=="function"||typeof model?.read!=="function"||typeof model?.transition!=="function"||!model.read(model.initial))return false;
      archiveModel=model;archiveState=model.initial;archiveIsLive=isLive;
      dialog.dataset.archive="";delete dialog.dataset.planet;dialog.style.setProperty("--dossier-accent","#78d9fa");
      get("dossierLabel").hidden=true;get("dossierSource").hidden=true;get("dossierCount").hidden=true;
      get("dossierLabel").textContent="";get("dossierSource").textContent="";get("dossierCount").textContent="";
      archiveLabelText.textContent=local?"Sezione":"Section";archiveLabel.hidden=false;
      archiveSelect.replaceChildren(...model.sections.map(section=>{const option=node("option",null,section.title);option.value=section.id;return option;}));
      get("close").textContent=closeLabel||(local?"Torna indietro":"Back");
      dialog.setAttribute("aria-describedby","dossierBody");renderArchiveSection();return true;
    },
  };
}
