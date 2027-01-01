export function buildTourHudPresentation({lang,active,complete,exploring,hasWaypoint,arrived,waypointName}){
  const tourCopy=lang==="it"?["Tour guidato","Prendi il comando","Volo libero","Riprendi tour","Tour completato"]:
    ["Guided tour","Take control","Free flight","Resume tour","Tour complete"];
  return {
    status:hasWaypoint?(arrived?(lang==="it"?"Destinazione raggiunta":"Destination reached"):(lang==="it"?"Rotta: ":"Course: ")+waypointName):complete&&!exploring?tourCopy[4]:tourCopy[active?0:2],
    leaveWaypointHidden:!hasWaypoint,
    buttonLabel:tourCopy[active?1:3],
    mode:hasWaypoint?"route":complete?"complete":active?"guided":"free",
    controlsUnavailable:complete,
    mobilePressed:String(active),
    mobileLabel:active?"AUTO":lang==="it"?"LIBERO":"FREE",
    autoLabel:(lang==="it"?"Pilota automatico":"Autopilot")+" — "+tourCopy[active?0:2]+". "+tourCopy[active?1:3]
  };
}
