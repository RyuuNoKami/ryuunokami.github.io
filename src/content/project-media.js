// Public portfolio assets only. First image in each group is the cover.
const media = (project, file, en, it, poster) => ({
  src: `assets/images/projects/${project}/${file}`, en, it,
  ...(poster ? { poster: `assets/images/projects/${project}/${poster}` } : {}),
});

// Additional screenshots are from the three linked Virtual Factory product pages.
const publisherScreens = (project, captions, omit = []) => captions.map(([en, it], index) => ({
  ...media(project, `screen-${String(index + 1).padStart(2, "0")}.webp`, en, it),
  detail: true,
})).filter((_, index) => !omit.includes(index + 1));

export const projectMedia = {
  catalyst: [
    media("catalyst", "dashboard.png", "Container management dashboard", "Dashboard per la gestione dei container"),
    media("catalyst", "nodes.png", "Cluster nodes", "Nodi del cluster"),
    media("catalyst", "node_designer.png", "Subversion service configuration", "Configurazione del servizio Subversion"),
    media("catalyst", "demo.gif", "Subversion demo with simulated deployment", "Demo Subversion con deploy simulato", "node_designer.png"),
  ],
  "human-body": [media("human-body", "cover.png", "Human Body AR artwork", "Immagine di Human Body AR"), ...publisherScreens("human-body", [
    ["App welcome screen","Schermata iniziale dell’app"],
    ["Human Body AR on a smartphone","Human Body AR su smartphone"],
    ["Anatomical model on a smartphone","Modello anatomico su smartphone"],
    ["Opening the AR experience","Avvio dell’esperienza AR"],
    ["Choosing an AR surface","Scelta della superficie per l’AR"],
    ["Placing the anatomy model","Posizionamento del modello anatomico"],
    ["Selecting a body system","Selezione di un sistema anatomico"],
    ["Interacting with the anatomy model","Interazione con il modello anatomico"],
    ["AR mode instructions","Istruzioni della modalità AR"],
    ["Scanning the surface","Scansione della superficie"],
    ["Detected surface grid","Griglia della superficie rilevata"],
    ["Anatomy model placed in AR","Modello anatomico posizionato in AR"],
    ["Nervous system view","Vista del sistema nervoso"],
    ["Switching anatomical layers","Cambio del livello anatomico"],
  ], [2, 3])],
  "solar-system": [media("solar-system", "cover.png", "Discovering Solar System preview", "Anteprima di Discovering Solar System"), ...publisherScreens("solar-system", [
    ["Planet view: Earth","Vista del pianeta Terra"],
    ["Solar system overview","Panoramica del sistema solare"],
    ["Planetary orbits and distance","Orbite e distanze dei pianeti"],
    ["Solar System AR outdoors","Sistema solare in AR all’aperto"],
    ["Solar system information panel","Pannello informativo sul sistema solare"],
    ["Solar System AR indoors","Sistema solare in AR in un ambiente interno"],
  ])],
  securkey: [media("securkey", "cover.png", "SecurKey artwork", "Immagine di SecurKey"), ...publisherScreens("securkey", [
    ["Welcome and registration","Benvenuto e registrazione"],
    ["Creating the app PIN","Creazione del PIN dell’app"],
    ["Attaching documents to a demo entry","Aggiunta di allegati a una scheda dimostrativa"],
    ["Adding a new service","Aggiunta di un nuovo servizio"],
    ["Example service fields","Campi di una scheda di esempio"],
  ])],
  "dino-vr": [
    media("dino-vr", "cover.png", "Dino VR Experience Steam cover", "Copertina Steam di Dino VR Experience"),
    ...publisherScreens("dino-vr", [
  [
    "Armored dinosaur in an arid habitat",
    "Dinosauro corazzato in un habitat arido"
  ],
  [
    "Museum entrance and interactive stations",
    "Ingresso del museo e postazioni interattive"
  ],
  [
    "Long-necked dinosaurs near water",
    "Dinosauri dal collo lungo vicino all’acqua"
  ],
  [
    "Underwater viewing room",
    "Sala panoramica subacquea"
  ],
  [
    "Spinosaurus in a wetland",
    "Spinosauro in un ambiente paludoso"
  ],
  [
    "Panoramic window of the underwater room",
    "Vetrata panoramica della sala subacquea"
  ],
  [
    "Overview of the museum hall",
    "Veduta dall’alto della sala del museo"
  ]
]),
    {...media("dino-vr", "video-1.webp", "Main trailer", "Trailer principale"), video: "https://video.akamai.steamstatic.com/store_trailers/4318300/1737088838/ac6e7567e4c6d8704870fa029637400863ef6192/1770045024/hls_264_master.m3u8?t=1770620547"},
    {...media("dino-vr", "video-2.webp", "Gameplay video", "Video di gameplay"), video: "https://video.akamai.steamstatic.com/store_trailers/4318300/629897452/1bd0a399bff7cb151e34c3d0eda6985639c162f8/1770043844/hls_264_master.m3u8?t=1770620548"},
    {...media("dino-vr", "video-3.webp", "Dino VR Experience trailer", "Trailer di Dino VR Experience"), video: "https://video.akamai.steamstatic.com/store_trailers/4318300/210289124/80b3335cbbad540de2d1a0e1940339084e3a2402/1770042322/hls_264_master.m3u8?t=1770620550"},
  ],
};
