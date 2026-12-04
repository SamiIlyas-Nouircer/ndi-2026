export type GuideArticle = {
  id: string
  title: string
  category: string
  summary: string
  urgent: string
  source: { name: string; url: string }
  steps: { title: string; text: string; photo?: { src: string; alt: string } }[]
}

export const guideArticles = [
  {
    id: 'coupure',
    title: 'Petite coupure',
    category: 'Blessure',
    summary: 'Si la coupure saigne, appuyez avec une compresse propre.',
    urgent: 'Si le saignement ne s’arrête pas, si la plaie est profonde ou si un objet est fiché dedans, demandez une aide médicale urgente.',
    source: { name: 'NHS · Cuts and grazes', url: 'https://www.nhs.uk/conditions/Cuts-and-grazes/' },
    steps: [
      { title: 'Préparer le matériel', text: 'Prenez une compresse propre, de l’eau potable et un pansement.',
        photo: { src: '/namib/guide/kit-coupure.jpg', alt: 'Compresses emballées, bouteille d’eau et pansements sur une toile propre' } },
      { title: 'Arrêter le saignement', text: 'Appuyez avec la compresse sur une petite coupure qui saigne.' },
      { title: 'Nettoyer et protéger', text: 'Une fois le saignement arrêté, rincez à l’eau potable et couvrez la coupure d’un pansement propre.' },
    ],
  },
  {
    id: 'serpent',
    title: 'Serpent aperçu',
    category: 'Observation',
    summary: 'Restez à distance du serpent et évitez la zone de l’observation.',
    urgent: 'Si une morsure est suspectée, demandez une aide médicale urgente et limitez vos mouvements.',
    source: { name: 'OMS · Snakebite envenoming', url: 'https://www.who.int/news-room/fact-sheets/detail/snakebite-envenoming' },
    steps: [
      { title: 'Vérifier le signalement à distance', text: 'La position de CH2019 indique le lieu de la prise de vue. L’identification reste à vérifier.',
        photo: { src: '/namib/scout-frame.jpg', alt: 'Image de simulation du robot CH2019 montrant un serpent possible sur la piste' } },
      { title: 'Éviter le passage', text: 'Revenez à la carte pour examiner un autre itinéraire. Gardez vos distances et laissez l’animal s’éloigner.' },
    ],
  },
  {
    id: 'hydratation',
    title: 'Chaleur et hydratation',
    category: 'Santé',
    summary: 'Dans cette simulation, le bracelet signale une baisse de l’indicateur d’hydratation.',
    urgent: 'Une estimation de capteur ne confirme pas un diagnostic. En cas de malaise, demandez de l’aide.',
    source: {
      name: 'CDC Yellow Book · Heat-related illness',
      url: 'https://www.cdc.gov/yellow-book/hcp/environmental-hazards-risks/heat-and-cold-illness-in-travelers.html',
    },
    steps: [
      { title: 'Vérifier la mesure', text: 'Ouvrez Santé et vérifiez que la mesure du bracelet est récente.',
        photo: { src: '/namib/guide/bracelet-sesriem.webp', alt: 'Une exploratrice à l’ombre consulte son bracelet, près de sa gourde à Sesriem' } },
      { title: 'Préparer un message', text: 'Partagez les symptômes signalés et la dernière position connue avec le QG si nécessaire.' },
    ],
  },
  {
    id: 'scorpion',
    title: 'Piqûre de scorpion signalée',
    category: 'Piqûre',
    summary: 'Éloignez-vous du scorpion et demandez rapidement un avis médical.',
    urgent: 'Une difficulté à respirer ou à avaler après la piqûre nécessite une aide médicale urgente.',
    source: {
      name: 'Namibia Standard Treatment Guidelines · 1.5',
      url: 'https://www.mhnamibia.com/pdf/mohss/Namibia%20Standard%20Treatment%20Guideline%202nd%20Edition%202021.pdf#page=40',
    },
    steps: [
      { title: 'Mettre de la distance', text: 'Éloignez-vous sans essayer de manipuler l’animal.' },
      { title: 'Donner le contexte', text: 'Indiquez l’heure estimée de la piqûre, les symptômes et votre position lorsque vous demandez de l’aide.' },
    ],
  },
] as const satisfies readonly GuideArticle[]

export type GuideId = typeof guideArticles[number]['id']
