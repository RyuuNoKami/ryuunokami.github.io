export function formatEarthMissionStep(altitudeKm,lang,hasHomeAim,homePhase){
  const altitude=altitudeKm<1?Math.round(altitudeKm*1000)+" m":altitudeKm.toFixed(1)+" km";
  const stages=lang==="it"?{clearance:"Risalita",cruise:"Rientro in corso",approach:"Avvicinamento"}:{clearance:"Climbing",cruise:"Returning",approach:"Approach"};
  const phase=hasHomeAim?stages[homePhase]:null;
  return (lang==="it"?"QUOTA ":"ALTITUDE ")+altitude+(phase?" · "+phase:"");
}
